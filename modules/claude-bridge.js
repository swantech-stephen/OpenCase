// Claude Code bridge (#612): lets Claude Code (or any MCP host) use SuperSuit's own agent tools on the case open in
// the browser. The server holds one queue per user: the MCP script (claude-code-plugin/supersuit-mcp.js) posts a
// tool call, the open SuperSuit tab picks it up with a long poll, runs it with the same tools the chat agent and the
// buttons use, and posts the result back. Nothing touches the case except through the tab, so its edits land in
// History like the chat agent's. Dual-format, no DOM code: server.js and the tests use it.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ClaudeBridge = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const TAB_GONE_MS = 45000;      // a tab that hasn't polled for this long is gone
  const POLL_MS = 25000;          // how long a tab's poll waits for a call
  const CALL_MS = 15 * 60000;     // how long a call waits for its result (subagents can take a while)
  const MAX_TOOLS = 600;
  const str = v => (v == null ? "" : String(v));

  /** Tool list from a tab, cleaned: [{ name, description, inputSchema, edits }] */
  function cleanTools(list) {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).filter(t => t && /^[a-z][a-z0-9_]{1,63}$/.test(str(t.name)) && !seen.has(t.name) && seen.add(t.name))
      .slice(0, MAX_TOOLS).map(t => ({
        name: t.name,
        description: str(t.description).slice(0, 2000),
        inputSchema: t.inputSchema && typeof t.inputSchema === "object" && t.inputSchema.type === "object" ? t.inputSchema : { type: "object", properties: {} },
        edits: !!t.edits,
        ...(t.core ? { core: true } : {})
      }));
  }

  function create({ now = () => Date.now(), timers = { setTimeout, clearTimeout } } = {}) {
    const users = new Map();
    let seq = 0;
    const user = id => {
      const k = str(id);
      if (!users.has(k)) users.set(k, { tools: [], caseTitle: "", allowEdits: false, seen: 0, queue: [], pollers: [], pending: new Map() });
      return users.get(k);
    };
    const connected = u => u.seen && now() - u.seen < TAB_GONE_MS;

    /** The tab says it's open and what it offers */
    function hello(userId, { tools, caseTitle, allowEdits } = {}) {
      const u = user(userId);
      u.tools = cleanTools(tools);
      u.caseTitle = str(caseTitle).slice(0, 200);
      u.allowEdits = !!allowEdits;
      u.seen = now();
      return { ok: true, tools: u.tools.length };
    }

    /** The tab turned the link off */
    function bye(userId) {
      const u = user(userId);
      u.seen = 0;
      u.tools = [];
      for (const p of u.pollers.splice(0)) p.resolve(null);
      for (const c of u.queue.splice(0)) c.resolve({ error: "SuperSuit stopped the Claude Code link." });
      return { ok: true };
    }

    function status(userId) {
      const u = user(userId);
      return { connected: !!connected(u), caseTitle: u.caseTitle, allowEdits: u.allowEdits, tools: u.tools.length, waiting: u.queue.length, running: u.pending.size };
    }

    const tools = userId => { const u = user(userId); return connected(u) ? u.tools : []; };

    /** The tab waits for the next call (resolves with { id, name, arguments } or null after POLL_MS) */
    function next(userId, { wait = POLL_MS } = {}) {
      const u = user(userId);
      u.seen = now();
      const c = u.queue.shift();
      if (c) { u.pending.set(c.id, c); return Promise.resolve({ id: c.id, name: c.name, arguments: c.arguments }); }
      const p = {};
      p.promise = new Promise(resolve => {
        p.resolve = v => { timers.clearTimeout(p.timer); resolve(v); };
        p.timer = timers.setTimeout(() => { u.pollers = u.pollers.filter(x => x !== p); u.seen = now(); resolve(null); }, wait);
        u.pollers.push(p);
      });
      return p.promise;
    }

    /** The tab's poll ended before it got an answer (the tab reloaded or closed): don't hand it a call */
    function drop(userId, promise) {
      const u = user(userId);
      const p = u.pollers.find(x => x.promise === promise);
      if (!p) return false;
      u.pollers = u.pollers.filter(x => x !== p);
      p.resolve(null);
      return true;
    }

    /** A call was handed to a poll whose connection had gone: put it back at the front of the line */
    function giveBack(userId, id) {
      const u = user(userId);
      const c = u.pending.get(str(id));
      if (!c) return false;
      u.pending.delete(c.id);
      const p = u.pollers.shift();
      if (p) { u.pending.set(c.id, c); p.resolve({ id: c.id, name: c.name, arguments: c.arguments }); }
      else u.queue.unshift(c);
      return true;
    }

    /** The tab's answer to a call */
    function result(userId, id, value) {
      const u = user(userId);
      u.seen = now();
      const c = u.pending.get(str(id));
      if (!c) return { ok: false, error: "No call waiting with that id (it may have timed out)." };
      u.pending.delete(c.id);
      c.resolve(value === undefined ? { ok: true } : value);
      return { ok: true };
    }

    /** Claude Code calls a tool: resolves with the tool's result, or { error } */
    function call(userId, name, args, { wait = CALL_MS } = {}) {
      const u = user(userId);
      if (!connected(u)) return Promise.resolve({ error: "SuperSuit isn't connected. Open SuperSuit in your browser and turn on AI settings → Connect Claude Code." });
      const tool = u.tools.find(t => t.name === name);
      if (!tool) return Promise.resolve({ error: `SuperSuit has no tool called ${str(name)}${u.allowEdits ? "" : " (or it changes the case, and SuperSuit allows Claude Code to read only: turn on \"Let Claude Code change the case\")"}.` });
      return new Promise(resolve => {
        const c = { id: `c${++seq}`, name, arguments: args && typeof args === "object" ? args : {} };
        c.timer = timers.setTimeout(() => {
          u.queue = u.queue.filter(x => x !== c);
          u.pending.delete(c.id);
          resolve({ error: `SuperSuit didn't answer within ${Math.round(wait / 60000)} minutes.` });
        }, wait);
        c.resolve = v => { timers.clearTimeout(c.timer); resolve(v); };
        const p = u.pollers.shift();
        if (p) { u.pending.set(c.id, c); p.resolve({ id: c.id, name: c.name, arguments: c.arguments }); }
        else u.queue.push(c);
      });
    }

    return { hello, bye, status, tools, next, result, call, drop, giveBack };
  }

  return { create, cleanTools, TAB_GONE_MS, POLL_MS, CALL_MS };
});
