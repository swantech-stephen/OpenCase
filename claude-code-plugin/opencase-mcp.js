#!/usr/bin/env node
// OpenCase for Claude Code (#612): an MCP server (stdio, no dependencies) that offers Claude Code the tools of the
// OpenCase case open in your browser. Each call goes to the OpenCase server, the open tab runs it with OpenCase's
// own tools (the same ones its chat assistant and buttons use), and the result comes back here.
//
// Where OpenCase is and how to sign in: OPENCASE_URL and OPENCASE_TOKEN, or ~/.opencase/claude-code.json, which
// OpenCase writes when you press "Make a link token" (AI settings → Claude Code) on the same computer.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

const VERSION = "1.0.0";
const MAX_TEXT = Number(process.env.OPENCASE_MAX_RESULT_CHARS) || 60000;
const STATUS_TOOL = "opencase_status";

function settings() {
  let file = {};
  try { file = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".opencase", "claude-code.json"), "utf8")); } catch {}
  return {
    url: String(process.env.OPENCASE_URL || file.url || "http://localhost:13641").replace(/\/+$/, ""),
    token: String(process.env.OPENCASE_TOKEN || file.token || "")
  };
}

const HOW = "Open OpenCase in your browser, click \"Claude Code\" in the top bar, press \"Make a link token\" and tick \"Connect Claude Code\".";

async function api(method, route, body) {
  const { url, token } = settings();
  if (!token) return { error: `No OpenCase link token yet. ${HOW}` };
  let res;
  try {
    res = await fetch(`${url}${route}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (err) {
    return { error: `Can't reach OpenCase at ${url} (${err.cause && err.cause.code || err.message}). Is it running? Set OPENCASE_URL if it's somewhere else.` };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { error: data.error || `OpenCase answered ${res.status}.` };
  return data;
}

const statusTool = {
  name: STATUS_TOOL,
  description: "Is OpenCase connected, which case is open, and can Claude Code change it or only read it? Call this first, and whenever an OpenCase tool says it isn't connected.",
  inputSchema: { type: "object", properties: {} }
};

let lastNames = "";
async function listTools() {
  const data = await api("GET", "/api/bridge/tools");
  const tools = Array.isArray(data.tools) ? data.tools : [];
  lastNames = tools.map(t => t.name).join(",");
  return [statusTool, ...tools.map(t => ({
    name: t.name,
    description: `${t.edits ? "[Changes the case] " : ""}${t.description}`.slice(0, 2000),
    inputSchema: t.inputSchema && t.inputSchema.type === "object" ? t.inputSchema : { type: "object", properties: {} },
    annotations: { readOnlyHint: !t.edits }
  }))];
}

function asText(value) {
  let text = typeof value === "string" ? value : JSON.stringify(value, null, 1);
  if (text === undefined) text = "OK";
  if (text.length > MAX_TEXT) text = `${text.slice(0, MAX_TEXT)}\n… (cut at ${MAX_TEXT} characters; ask for less, e.g. fewer pages)`;
  return text;
}

async function callTool(name, args) {
  if (name === STATUS_TOOL) {
    const s = await api("GET", "/api/bridge/status");
    if (s.error) return { content: [{ type: "text", text: s.error }], isError: true };
    const text = s.connected
      ? `Connected to OpenCase. Open case: ${s.caseTitle || "(untitled)"}. ${s.tools} tools. Claude Code can ${s.allowEdits ? "read and change the case (each change is saved in OpenCase's History, so the person can undo it)" : "only read the case (the person can allow changes in OpenCase)"}.`
      : `OpenCase is running but no tab is connected. ${HOW}`;
    return { content: [{ type: "text", text }] };
  }
  const data = await api("POST", "/api/bridge/call", { name, arguments: args || {} });
  const result = data.error ? { error: data.error } : data.result;
  const failed = !!(result && typeof result === "object" && result.error);
  return { content: [{ type: "text", text: asText(result) }], ...(failed ? { isError: true } : {}) };
}

// --- JSON-RPC over stdio (one JSON message per line) --------------------------------------------------------------

const send = msg => process.stdout.write(`${JSON.stringify(msg)}\n`);
const reply = (id, result) => ({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

const INSTRUCTIONS = "These tools work on the case open in OpenCase, a litigation workspace, through the person's browser tab. Start with opencase_status, then get_case_overview or list_documents. Cite the case's own documents for facts (Exhibit 3, Pg 2). Tools marked [Changes the case] edit it; each change goes into OpenCase's History. Describe what the documents and rules say; don't present it as legal advice.";

/** One JSON-RPC message in, the reply out (null for a notification) */
async function handle(msg) {
  const { id, method, params } = msg || {};
  const isRequest = id !== undefined && id !== null;
  try {
    if (method === "initialize") {
      return reply(id, {
        protocolVersion: (params && params.protocolVersion) || "2025-06-18",
        capabilities: { tools: { listChanged: true } },
        serverInfo: { name: "opencase", version: VERSION },
        instructions: INSTRUCTIONS
      });
    }
    if (method === "ping") return reply(id, {});
    if (method === "tools/list") return reply(id, { tools: await listTools() });
    if (method === "tools/call") return reply(id, await callTool(params && params.name, params && params.arguments));
    if (method === "resources/list") return reply(id, { resources: [] });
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
    if (names !== lastNames) { lastNames = names; send({ jsonrpc: "2.0", method: "notifications/tools/list_changed" }); }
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

module.exports = { handle, listTools, callTool, settings, asText };
