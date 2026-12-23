// Function Module: the Claude Code link (#612). With it on, Claude Code (through the SuperSuit plugin's MCP script)
// can use the same tools as SuperSuit's own chat agent on the case open here. This tab waits for calls (a long poll
// to the SuperSuit server), runs each with the tool's own function, and sends the result back. Changing the case
// needs "Let Claude Code change the case"; each change is its own History entry, so Undo takes it back.

var claudeCodeLink = {
  on: false, allowEdits: false, connected: false, error: "", calls: [], token: null, savedTo: null, url: "", loop: 0
};
const CLAUDE_LINK_KEY = "opencase:claudeCodeLink";
const CLAUDE_MAX_RESULT = 60000;   // characters of one result sent to Claude Code
const CLAUDE_SKIP = new Set(["run_subagents", "find_tools"]);

/** The tools Claude Code is offered: the chat agent's read tools, plus the actions when edits are allowed */
window.claudeCodeTools = function claudeCodeTools(allowEdits = claudeCodeLink.allowEdits) {
  const registered = AgentTools.schemas("agent");
  const read = [...(window.CHAT_TOOLS || []), ...registered.read];
  const actions = allowEdits ? [...ChatAgent.ACTION_TOOLS, ...registered.actions] : [];
  const seen = new Set();
  const out = [];
  for (const [list, edits] of [[read, false], [actions, true]]) {
    for (const t of list) {
      const f = t.function || t;
      if (!f || !f.name || seen.has(f.name) || CLAUDE_SKIP.has(f.name)) continue;
      seen.add(f.name);
      out.push({ name: f.name, description: f.description || "", inputSchema: f.parameters || { type: "object", properties: {} }, edits, core: ToolRouter.CORE.includes(f.name) });
    }
  }
  return out;
};

/** Nothing a person entered: "", 0, false, and lists or objects of only those */
function claudeEmpty(v) {
  if (v == null || v === "" || v === 0 || v === false) return true;
  if (Array.isArray(v)) return v.every(claudeEmpty);
  if (typeof v === "object") return Object.values(v).every(claudeEmpty);
  return false;
}
let claudeRunning = 0;

const claudeIsEdit = name => ChatAgent.isActionTool(name) || !!(AgentTools.get(name) && AgentTools.get(name).edits);

/** Runs one call from Claude Code with the tool's own function. Returns the result for Claude Code. */
window.runClaudeCodeCall = async function runClaudeCodeCall(name, args) {
  const edits = claudeIsEdit(name);
  if (CLAUDE_SKIP.has(name)) return { error: `${name} isn't offered to Claude Code.` };
  if (edits && !claudeCodeLink.allowEdits) return { error: "SuperSuit lets Claude Code read the case only. Ask the person to turn on \"Let Claude Code change the case\" in SuperSuit (AI settings → Claude Code)." };
  const run = ChatAgent.createRun("agent", { ...agentLimits(), edits: 0 });
  let result, step;
  if (edits) holdCaseHistory(`Claude Code: ${name.replace(/_/g, " ")}`);
  // Many tools make an empty holder in the case the first time they look (caseData.venue = { … }). On its own that
  // isn't a change: without this, a tool that only looked, or failed, left a History entry with nothing in it.
  const had = new Set(Object.keys(caseData));
  claudeRunning++;
  try {
    if (AgentTools.has(name)) {
      const out = await AgentTools.call(name, args || {}, { run, caseData, subagent: null, inPool: false,
        claimEdit: () => ChatAgent.claimEdit(run), fail: error => ({ result: { error } }) });
      result = out.result; step = out.step && out.step.text;
    } else if (ChatAgent.isActionTool(name)) {
      const out = await runAgentAction(name, JSON.stringify(args || {}), run);
      result = out.result; step = out.step && out.step.text;
    } else {
      result = await executeChatTool(name, args || {});
    }
    // The built-in tools: a left-out argument reads as "undefined" in their errors too
    if (!AgentTools.has(name) && result && typeof result === "object" && !Array.isArray(result)) {
      const schema = claudeCodeTools(true).find(t => t.name === name);
      if (typeof result.error === "string") result = { ...result, error: AgentTools.missingArg(result.error, schema && { parameters: schema.inputSchema }) };
      result = AgentTools.noteArgs({ ...result }, args, schema && schema.inputSchema);
    }
  } catch (err) {
    result = { error: err && err.message ? err.message : String(err) };
  } finally {
    claudeRunning--;
    const failed = !!(result && typeof result === "object" && result.error);
    // A tool that failed leaves nothing new behind. Only when nothing else is mid-call: another call may be about
    // to fill a holder it just made
    if (!claudeRunning) for (const k of Object.keys(caseData)) if (!had.has(k) && ((failed && edits) || claudeEmpty(caseData[k]))) delete caseData[k];
    if (edits) {
      const changed = await releaseCaseHistory();
      if (changed) {
        if (typeof renderAll === "function") renderAll();
        if (step) notify(`Claude Code: ${step}`, "success");
      }
    }
  }
  // Claude Code reads far more than a small local model, but a whole large case in one answer still fills it up
  result = ToolRouter.fitResult(result, CLAUDE_MAX_RESULT);
  if (step && result && typeof result === "object" && !Array.isArray(result) && !result.step) result = { ...result, step };
  return result === undefined ? { ok: true } : result;
};

function claudeSaveSettings() {
  try { localStorage.setItem(CLAUDE_LINK_KEY, JSON.stringify({ on: claudeCodeLink.on, allowEdits: claudeCodeLink.allowEdits })); } catch {}
}

async function claudeHello() {
  const r = await fetch("/api/bridge/hello", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tools: claudeCodeTools(), caseTitle: ((document.getElementById("matterTitle") || {}).firstChild || {}).textContent || "", allowEdits: claudeCodeLink.allowEdits }) });
  if (!r.ok) throw new Error(r.status === 401 ? "Sign in to SuperSuit to use the Claude Code link." : `SuperSuit server error ${r.status}`);
}

async function claudeAnswer(call) {
  const entry = { id: call.id, name: call.name, at: new Date().toISOString(), state: "running" };
  claudeCodeLink.calls.unshift(entry);
  claudeCodeLink.calls.length = Math.min(claudeCodeLink.calls.length, 30);
  renderClaudeCodeLink();
  const result = await runClaudeCodeCall(call.name, call.arguments);
  entry.state = result && result.error ? "error" : "done";
  entry.note = result && result.error ? String(result.error).slice(0, 160) : (result && result.step) || "";
  renderClaudeCodeLink();
  let body;
  try { body = JSON.stringify({ id: call.id, result }); } catch { body = JSON.stringify({ id: call.id, result: { error: "The result couldn't be sent." } }); }
  await fetch("/api/bridge/result", { method: "POST", headers: { "Content-Type": "application/json" }, body }).catch(() => {});
}

/** Turns the link on or off (remembered, so it reconnects when SuperSuit opens again) */
window.setClaudeCodeLink = async function setClaudeCodeLink(on) {
  claudeCodeLink.on = !!on;
  claudeSaveSettings();
  const loop = ++claudeCodeLink.loop;
  if (!on) {
    claudeCodeLink.connected = false;
    renderClaudeCodeLink();
    await fetch("/api/bridge/bye", { method: "POST" }).catch(() => {});
    return;
  }
  let failures = 0;
  while (claudeCodeLink.on && loop === claudeCodeLink.loop) {
    try {
      if (!claudeCodeLink.connected) { await claudeHello(); claudeCodeLink.connected = true; claudeCodeLink.error = ""; renderClaudeCodeLink(); }
      const r = await fetch("/api/bridge/next");
      if (!r.ok) throw new Error(r.status === 401 ? "Sign in to SuperSuit to use the Claude Code link." : `SuperSuit server error ${r.status}`);
      const { call, known } = await r.json();
      if (loop !== claudeCodeLink.loop) break;
      if (known === false) claudeCodeLink.connected = false;   // the server restarted: say hello again
      if (call) claudeAnswer(call);
      failures = 0;
    } catch (err) {
      claudeCodeLink.connected = false;
      claudeCodeLink.error = err.message || String(err);
      renderClaudeCodeLink();
      failures++;
      await new Promise(res => setTimeout(res, Math.min(30000, 2000 * failures)));
    }
  }
};

/** Edits on or off: the tool list Claude Code sees changes with it */
window.setClaudeCodeEdits = function setClaudeCodeEdits(allow) {
  claudeCodeLink.allowEdits = !!allow;
  claudeSaveSettings();
  if (claudeCodeLink.on) claudeHello().catch(() => {});
  renderClaudeCodeLink();
};

/** A new link token for the plugin; on this computer it's saved where the plugin looks (~/.supersuit) */
window.makeClaudeCodeToken = async function makeClaudeCodeToken() {
  const r = await fetch("/api/bridge/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ save: true }) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { notify(data.error || `Couldn't make a token (${r.status}).`, "error"); return null; }
  claudeCodeLink.token = data.token;
  claudeCodeLink.savedTo = data.savedTo;
  claudeCodeLink.url = data.url;
  renderClaudeCodeLink();
  return data;
};

/** The app bar button and the dialog's live parts */
window.renderClaudeCodeLink = function renderClaudeCodeLink() {
  const btn = document.getElementById("claudeCodeButton");
  if (btn) {
    btn.textContent = !claudeCodeLink.on ? "Claude Code" : claudeCodeLink.connected ? "Claude Code: on" : "Claude Code: connecting";
    btn.classList.toggle("is-on", claudeCodeLink.on && claudeCodeLink.connected);
  }
  const chip = document.getElementById("claudeCodeStatus");
  if (chip) chip.hidden = !(claudeCodeLink.on && claudeCodeLink.connected);
  const box = document.getElementById("claudeCodeBox");
  if (!box) return;
  const state = box.querySelector(".cc-state");
  state.textContent = !claudeCodeLink.on ? "Off: Claude Code can't reach this case." : claudeCodeLink.connected
    ? `On: Claude Code can ${claudeCodeLink.allowEdits ? "read and change" : "read"} the case open here.` : `Connecting…${claudeCodeLink.error ? ` (${claudeCodeLink.error})` : ""}`;
  state.className = `cc-state ${claudeCodeLink.on && claudeCodeLink.connected ? "is-on" : ""}`;
  const tok = box.querySelector(".cc-token");
  if (claudeCodeLink.token) {
    tok.hidden = false;
    tok.querySelector(".cc-token-saved").textContent = claudeCodeLink.savedTo
      ? `Saved for Claude Code on this computer (${claudeCodeLink.savedTo}). The plugin finds it there.`
      : "Not saved on this computer: set these before starting Claude Code.";
    tok.querySelector("code.cc-env").textContent = `OPENCASE_URL=${claudeCodeLink.url}\nOPENCASE_TOKEN=${claudeCodeLink.token}`;
  } else tok.hidden = true;
  const list = box.querySelector(".cc-calls");
  list.innerHTML = claudeCodeLink.calls.length ? claudeCodeLink.calls.map(c => `<li class="cc-call is-${c.state}"><span class="cc-call-name">${esc(c.name)}</span> <span class="muted">${esc(new Date(c.at).toLocaleTimeString())}${c.state === "running" ? " · running" : ""}</span>${c.note ? `<div class="cc-call-note">${esc(c.note)}</div>` : ""}</li>`).join("")
    : `<li class="muted">No calls yet.</li>`;
};

window.openClaudeCodeLink = function openClaudeCodeLink() {
  const box = document.createElement("div");
  box.id = "claudeCodeBox";
  box.className = "claude-code-box";
  box.innerHTML = `
    <p>Work on this case from <strong>Claude Code</strong>: it gets the same tools as SuperSuit's own assistant (read the documents, find responses, check the facts, draft…) and uses them on the case open in this tab.</p>
    <ol class="cc-steps">
      <li>In Claude Code, add the SuperSuit plugin:<pre><code>/plugin marketplace add swantech-stephen/SuperSuit
/plugin install supersuit@supersuit</code></pre></li>
      <li><button type="button" class="btn" onclick="makeClaudeCodeToken()">Make a link token</button> <span class="muted">(a new one replaces the old)</span>
        <div class="cc-token" hidden><p class="cc-token-saved"></p><pre><code class="cc-env"></code></pre></div></li>
      <li>Keep SuperSuit open with the link on, then ask Claude Code about your case.</li>
    </ol>
    <label class="cc-check"><input type="checkbox" id="claudeCodeOn" ${claudeCodeLink.on ? "checked" : ""} onchange="setClaudeCodeLink(this.checked)"> <span><strong>Connect Claude Code</strong> to this tab</span></label>
    <label class="cc-check"><input type="checkbox" id="claudeCodeEdits" ${claudeCodeLink.allowEdits ? "checked" : ""} onchange="setClaudeCodeEdits(this.checked)"> <span><strong>Let Claude Code change the case</strong>: each change is saved in History, so Undo takes it back. Off, it can only read.</span></label>
    <p class="cc-state"></p>
    <h3 class="cc-heading">Recent calls</h3>
    <ul class="cc-calls"></ul>`;
  openDialog({ title: "Claude Code", content: box, actions: [{ label: "Close", value: "close" }] });
  renderClaudeCodeLink();
};

/** On start: reconnect if the link was on last time */
window.initClaudeCodeLink = function initClaudeCodeLink() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(CLAUDE_LINK_KEY) || "null"); } catch {}
  claudeCodeLink.allowEdits = !!(saved && saved.allowEdits);
  renderClaudeCodeLink();
  if (saved && saved.on && !document.body.classList.contains("is-demo")) setClaudeCodeLink(true);
};
