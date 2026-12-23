#!/usr/bin/env node
// SuperSuit for Claude Code (#612): an MCP server (stdio, no dependencies) that offers Claude Code the tools of the
// SuperSuit case open in your browser. Each call goes to the SuperSuit server, the open tab runs it with SuperSuit's
// own tools (the same ones its chat assistant and buttons use), and the result comes back here.
//
// Where SuperSuit is and how to sign in: SUPERSUIT_URL and SUPERSUIT_TOKEN, or ~/.supersuit/claude-code.json, which
// SuperSuit writes when you press "Make a link token" (AI settings → Claude Code) on the same computer.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

const VERSION = "1.0.0";
// Settings are read under SuperSuit's name first, then under the project's earlier name (OPENCASE_…, ~/.opencase),
// so a setup made before the rename keeps working
const env = name => process.env[`SUPERSUIT_${name}`] || process.env[`OPENCASE_${name}`] || "";
const MAX_TEXT = Number(env("MAX_RESULT_CHARS")) || 60000;
const STATUS_TOOL = "supersuit_status";
const OLD_STATUS_TOOL = "opencase_status";   // what the commands called it before the rename

function settings() {
  let file = {};
  for (const dir of [".supersuit", ".opencase"]) {
    try { file = JSON.parse(fs.readFileSync(path.join(os.homedir(), dir, "claude-code.json"), "utf8")); break; } catch {}
  }
  return {
    url: String(env("URL") || file.url || "http://localhost:13641").replace(/\/+$/, ""),
    token: String(env("TOKEN") || file.token || "")
  };
}

const HOW = "Open SuperSuit in your browser, open Settings → Claude Code in the top bar, press \"Make a link token\" and tick \"Connect Claude Code\".";

async function api(method, route, body) {
  const { url, token } = settings();
  if (!token) return { error: `No SuperSuit link token yet. ${HOW}` };
  let res;
  try {
    res = await fetch(`${url}${route}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (err) {
    return { error: `Can't reach SuperSuit at ${url} (${err.cause && err.cause.code || err.message}). Is it running? Set SUPERSUIT_URL if it's somewhere else.` };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { error: data.error || `SuperSuit answered ${res.status}.` };
  return data;
}

const statusTool = {
  name: STATUS_TOOL,
  description: "Is SuperSuit connected, which case is open, and can Claude Code change it or only read it? Call this first, and whenever a SuperSuit tool says it isn't connected.",
  inputSchema: { type: "object", properties: {} }
};

// --- A short tool list for hosts that load every tool into the conversation (#1326) ----------------------------
// With changes allowed SuperSuit offers several hundred tools; their descriptions alone are longer than many models'
// whole context. Claude Code loads tools as it needs them, so it gets them all. Other hosts get SuperSuit's core
// tools plus find_tools and call_tool, which reach the rest. SUPERSUIT_TOOLS=all or =short overrides the choice.
const FIND_TOOL = "find_tools";
const CALL_TOOL = "call_tool";
const SHORT_OVER = 80;
let client = "";

function wantShort(count) {
  const mode = String(env("TOOLS")).toLowerCase();
  if (mode === "all") return false;
  if (mode === "short") return true;
  return count > SHORT_OVER && !/claude[\s-]?code/i.test(client);
}

const asMcpTool = t => ({
  name: t.name,
  description: `${t.edits ? "[Changes the case] " : ""}${t.description}`.slice(0, 2000),
  inputSchema: t.inputSchema && t.inputSchema.type === "object" ? t.inputSchema : { type: "object", properties: {} },
  annotations: { readOnlyHint: !t.edits }
});

const words = text => String(text || "").toLowerCase().replace(/_/g, " ").match(/[a-z0-9]{2,}/g) || [];
const STOP = new Set(["the", "and", "for", "with", "that", "this", "from", "what", "how", "can", "you", "are", "all", "any", "one", "use", "tool", "tools", "case", "to", "of", "in", "on", "is", "it", "my", "me", "do", "an", "or", "be"]);

/** The tools that best fit some words: a word in the name counts most, a rare word more than a common one */
function findTools(tools, query, limit = 8) {
  const q = [...new Set(words(query).filter(w => !STOP.has(w)))];
  if (!q.length) return [];
  const docs = tools.map(t => ({ t, name: new Set(words(t.name)), body: new Set(words(t.description)) }));
  const stem = w => (w.length > 4 ? w.replace(/(ing|ions?|es|s)$/, "") : w);
  const has = (set, w) => set.has(w) || [...set].some(x => stem(x) === stem(w));
  const rare = w => Math.log(1 + docs.length / (1 + docs.filter(d => has(d.name, w) || has(d.body, w)).length));
  const exact = query.trim().toLowerCase().replace(/\s+/g, "_");
  return docs.map(d => ({ t: d.t, score: (d.t.name === exact ? 100 : 0) + q.reduce((n, w) => n + (has(d.name, w) ? 3 : has(d.body, w) ? 1 : 0) * rare(w), 0) }))
    .filter(x => x.score > 0).sort((a, b) => b.score - a.score || a.t.name.localeCompare(b.t.name)).slice(0, Math.max(1, Math.min(20, Number(limit) || 8))).map(x => x.t);
}

function shortList(tools) {
  const canEdit = tools.some(t => t.edits);
  return [
    ...tools.filter(t => t.core).map(asMcpTool),
    {
      name: FIND_TOOL,
      description: `SuperSuit has ${tools.length} tools; only the main ones are listed. Describe what you want to do (for example "draft a motion to compel", "deadlines", "add a fact to the chronology") and this returns the tools that fit, each with its arguments. Then run one with ${CALL_TOOL}.`,
      inputSchema: { type: "object", properties: { query: { type: "string", description: "What you want to do, in a few words." }, limit: { type: "integer", description: "How many to return (default 8, at most 20)." } }, required: ["query"] },
      annotations: { readOnlyHint: true }
    },
    {
      name: CALL_TOOL,
      description: `Runs a SuperSuit tool by name, with the arguments ${FIND_TOOL} showed for it.${canEdit ? " Some tools change the case; each change is saved in SuperSuit's History." : " SuperSuit lets you read the case only, so tools that change it aren't offered."}`,
      inputSchema: { type: "object", properties: { name: { type: "string", description: `The tool's name, from ${FIND_TOOL}.` }, arguments: { type: "object", description: "The tool's arguments." } }, required: ["name"] },
      annotations: { readOnlyHint: !canEdit }
    }
  ];
}

let lastNames = "";
let lastTools = [];
async function allTools() {
  const data = await api("GET", "/api/bridge/tools");
  lastTools = Array.isArray(data.tools) ? data.tools : [];
  lastNames = lastTools.map(t => t.name).join(",");
  return lastTools;
}

async function listTools() {
  const tools = await allTools();
  return [statusTool, ...(wantShort(tools.length) ? shortList(tools) : tools.map(asMcpTool))];
}

function asText(value) {
  let text = typeof value === "string" ? value : JSON.stringify(value, null, 1);
  if (text === undefined) text = "OK";
  if (text.length > MAX_TEXT) text = `${text.slice(0, MAX_TEXT)}\n… (cut at ${MAX_TEXT} characters; ask for less, e.g. fewer pages)`;
  return text;
}

async function callTool(name, args) {
  if (name === STATUS_TOOL || name === OLD_STATUS_TOOL) {
    const s = await api("GET", "/api/bridge/status");
    if (s.error) return { content: [{ type: "text", text: s.error }], isError: true };
    const text = s.connected
      ? `Connected to SuperSuit. Open case: ${s.caseTitle || "(untitled)"}. ${s.tools} tools. Claude Code can ${s.allowEdits ? "read and change the case (each change is saved in SuperSuit's History, so the person can undo it)" : "only read the case (the person can allow changes in SuperSuit)"}.`
      : `SuperSuit is running but no tab is connected. ${HOW}`;
    return { content: [{ type: "text", text }] };
  }
  if (name === FIND_TOOL && !lastTools.some(t => t.name === FIND_TOOL)) {
    const tools = lastTools.length ? lastTools : await allTools();
    const found = findTools(tools, args && args.query, args && args.limit);
    if (!found.length) return { content: [{ type: "text", text: tools.length ? `No SuperSuit tool fits "${String(args && args.query || "").slice(0, 80)}". Try other words, such as the name of the document or step.` : `SuperSuit isn't connected. ${HOW}` }], isError: true };
    return { content: [{ type: "text", text: asText(found.map(t => ({ name: t.name, changes_the_case: !!t.edits, description: t.description, arguments: t.inputSchema && t.inputSchema.properties || {}, ...(t.inputSchema && t.inputSchema.required ? { required: t.inputSchema.required } : {}) }))) }] };
  }
  if (name === CALL_TOOL && !lastTools.some(t => t.name === CALL_TOOL)) {
    const inner = args && typeof args.name === "string" ? args.name.trim() : "";
    if (!inner || inner === CALL_TOOL) return { content: [{ type: "text", text: `Give the tool's name (from ${FIND_TOOL}) in "name" and its arguments in "arguments".` }], isError: true };
    let innerArgs = args.arguments;
    if (typeof innerArgs === "string") { try { innerArgs = JSON.parse(innerArgs); } catch { return { content: [{ type: "text", text: "\"arguments\" wasn't valid JSON. Send it as an object." }], isError: true }; } }
    return callTool(inner, innerArgs && typeof innerArgs === "object" ? innerArgs : {});
  }
  const data = await api("POST", "/api/bridge/call", { name, arguments: args || {} });
  const result = data.error ? { error: data.error } : data.result;
  const failed = !!(result && typeof result === "object" && result.error);
  return { content: [{ type: "text", text: asText(result) }], ...(failed ? { isError: true } : {}) };
}

// --- Documents as resources (#618): @-mention a document or one page of it -------------------------------------

const DOC_URI = "supersuit://document/";
const MAX_DOC_PAGES = 40;
const docUri = (ref, page) => `${DOC_URI}${encodeURIComponent(ref)}${page ? `/page/${page}` : ""}`;

/** supersuit://document/Exhibit%203[/page/2] → { ref, page } (null when it isn't one of ours); the earlier opencase:// is read too */
function parseDocUri(uri) {
  const m = String(uri || "").match(/^(?:supersuit|opencase):\/\/document\/([^/]+)(?:\/page\/(\d+))?\/?$/);
  if (!m) return null;
  let ref;
  try { ref = decodeURIComponent(m[1]); } catch { return null; }
  return { ref, page: m[2] ? Number(m[2]) : null };
}

async function bridgeCall(name, args) {
  const data = await api("POST", "/api/bridge/call", { name, arguments: args || {} });
  if (data.error) return { error: data.error };
  const r = data.result;
  return r && typeof r === "object" && r.error ? { error: r.error } : { result: r };
}

async function listResources() {
  const { result } = await bridgeCall("list_documents", {});
  const docs = result && Array.isArray(result.documents) ? result.documents : [];
  return docs.map(d => ({
    uri: docUri(d.ref),
    name: d.ref,
    title: d.title ? `${d.ref}: ${d.title}` : d.ref,
    description: [d.from, `${d.pages} page${d.pages === 1 ? "" : "s"}`, d.file, d.description].filter(Boolean).join(" · ").slice(0, 400),
    mimeType: "text/plain"
  }));
}

const RESOURCE_TEMPLATES = [{
  uriTemplate: `${DOC_URI}{document}/page/{page}`,
  name: "document-page",
  title: "One page of a case document",
  description: "One page of a document in the case open in SuperSuit, e.g. supersuit://document/Exhibit%203/page/2. {document} is the ref from the resource list (\"Answer\", \"Discovery 2\", \"Exhibit 3\").",
  mimeType: "text/plain"
}];

async function readResource(uri) {
  const want = parseDocUri(uri);
  if (!want) throw new Error(`Not a SuperSuit document: ${uri}`);
  let pages = want.page ? [want.page] : null;
  if (!pages) {
    const { result, error } = await bridgeCall("list_documents", {});
    if (error) throw new Error(error);
    const doc = (result && result.documents || []).find(d => d.ref.toLowerCase() === want.ref.toLowerCase());
    if (!doc) throw new Error(`The case has no document called ${want.ref}.`);
    pages = Array.from({ length: Math.min(doc.pages, MAX_DOC_PAGES) }, (_, i) => i + 1);
  }
  const { result, error } = await bridgeCall("read_pages", { document: want.ref, pages });
  if (error) throw new Error(error);
  const text = result && typeof result.text === "string" ? result.text : asText(result);
  return { contents: [{ uri, mimeType: "text/plain", text: asText(text) }] };
}

// --- JSON-RPC over stdio (one JSON message per line) --------------------------------------------------------------

const send = msg => process.stdout.write(`${JSON.stringify(msg)}\n`);
const reply = (id, result) => ({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

const INSTRUCTIONS = "These tools work on the case open in SuperSuit, a litigation workspace, through the person's browser tab. Start with supersuit_status, then get_case_overview or list_documents. Cite the case's own documents for facts (Exhibit 3, Pg 2). Tools marked [Changes the case] edit it; each change goes into SuperSuit's History. Describe what the documents and rules say; don't present it as legal advice.";

/** One JSON-RPC message in, the reply out (null for a notification) */
async function handle(msg) {
  const { id, method, params } = msg || {};
  const isRequest = id !== undefined && id !== null;
  try {
    if (method === "initialize") {
      client = String(params && params.clientInfo && params.clientInfo.name || "");
      return reply(id, {
        protocolVersion: (params && params.protocolVersion) || "2025-06-18",
        capabilities: { tools: { listChanged: true }, resources: { listChanged: true } },
        serverInfo: { name: "supersuit", version: VERSION },
        instructions: wantShort(SHORT_OVER + 1) ? `${INSTRUCTIONS} Only the main tools are listed: use ${FIND_TOOL} to find the others (drafting, discovery, deadlines, trial) and ${CALL_TOOL} to run one.` : INSTRUCTIONS
      });
    }
    if (method === "ping") return reply(id, {});
    if (method === "tools/list") return reply(id, { tools: await listTools() });
    if (method === "tools/call") return reply(id, await callTool(params && params.name, params && params.arguments));
    if (method === "resources/list") return reply(id, { resources: await listResources() });
    if (method === "resources/templates/list") return reply(id, { resourceTemplates: RESOURCE_TEMPLATES });
    if (method === "resources/read") return reply(id, await readResource(params && params.uri));
    if (method === "prompts/list") return reply(id, { prompts: [] });
    if (isRequest) return fail(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    if (isRequest) return fail(id, -32603, err && err.message ? err.message : String(err));
  }
  return null;
}

// The tab can turn edits on or off, or connect after Claude Code started: tell Claude Code the list changed
let watching = null;
function watch() {
  if (watching) return;
  watching = setInterval(async () => {
    const data = await api("GET", "/api/bridge/tools").catch(() => ({}));
    const names = (Array.isArray(data.tools) ? data.tools : []).map(t => t.name).join(",");
    if (names !== lastNames) {
      lastNames = names;
      send({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
      send({ jsonrpc: "2.0", method: "notifications/resources/list_changed" });
    }
  }, 15000);
  watching.unref();
}

if (require.main === module) {
  let buf = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", chunk => {
    buf += chunk;
    let at;
    while ((at = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, at).trim();
      buf = buf.slice(at + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { send(fail(null, -32700, "Parse error")); continue; }
      if (msg.method === "notifications/initialized") watch();
      handle(msg).then(out => { if (out) send(out); });
    }
  });
  process.stdin.on("end", () => process.exit(0));
}

module.exports = { handle, listTools, callTool, findTools, shortList, wantShort, settings, asText, parseDocUri, docUri, listResources, readResource };
