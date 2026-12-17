// Claude Code bridge queue (#612): calls wait for the open tab, results come back, a closed tab is reported.
const test = require("node:test");
const assert = require("node:assert");
const ClaudeBridge = require("../modules/claude-bridge");
const MCP = require("../claude-code-plugin/opencase-mcp");

const fakeTimers = () => {
  const list = [];
  return {
    list,
    setTimeout: (fn, ms) => { const t = { fn, ms, done: false }; list.push(t); return t; },
    clearTimeout: t => { if (t) t.done = true; },
    fire: ms => list.filter(t => !t.done && t.ms === ms).forEach(t => { t.done = true; t.fn(); })
  };
};
const tools = [
  { name: "get_timeline", description: "Read the timeline", inputSchema: { type: "object", properties: {} } },
  { name: "add_timeline_event", description: "Add an event", inputSchema: { type: "object", properties: { date: { type: "string" } } }, edits: true }
];

test("a call before any tab connects says how to connect", async () => {
  const b = ClaudeBridge.create();
  const r = await b.call(1, "get_timeline", {});
  assert.match(r.error, /isn't connected/);
  assert.deepStrictEqual(b.tools(1), []);
});

test("a waiting tab gets the call and its result reaches Claude Code", async () => {
  const timers = fakeTimers();
  const b = ClaudeBridge.create({ timers });
  b.hello(1, { tools, caseTitle: "Stone v. Harbor", allowEdits: true });
  const poll = b.next(1);
  const pending = b.call(1, "get_timeline", { x: 1 });
  const got = await poll;
  assert.strictEqual(got.name, "get_timeline");
  assert.deepStrictEqual(got.arguments, { x: 1 });
  assert.strictEqual(b.status(1).running, 1);
  assert.deepStrictEqual(b.result(1, got.id, { events: 2 }), { ok: true });
  assert.deepStrictEqual(await pending, { events: 2 });
  assert.strictEqual(b.status(1).running, 0);
});

test("a call made while no poll waits is queued for the next poll", async () => {
  const b = ClaudeBridge.create({ timers: fakeTimers() });
  b.hello(1, { tools });
  const pending = b.call(1, "get_timeline");
  assert.strictEqual(b.status(1).waiting, 1);
  const got = await b.next(1);
  b.result(1, got.id, "done");
  assert.strictEqual(await pending, "done");
});

test("users don't see each other's calls", async () => {
  const b = ClaudeBridge.create({ timers: fakeTimers() });
  b.hello(1, { tools }); b.hello(2, { tools });
  b.call(1, "get_timeline");
  assert.strictEqual(b.status(2).waiting, 0);
  assert.strictEqual(b.status(1).waiting, 1);
  assert.strictEqual(b.result(2, "c1", "x").ok, false);
});

test("a tool the tab didn't offer is refused with a hint about changes", async () => {
  const b = ClaudeBridge.create({ timers: fakeTimers() });
  b.hello(1, { tools: tools.slice(0, 1), allowEdits: false });
  const r = await b.call(1, "add_timeline_event", {});
  assert.match(r.error, /no tool called add_timeline_event/);
  assert.match(r.error, /change the case/);
});

test("a tab that stops polling counts as gone", async () => {
  let t = 1000;
  const b = ClaudeBridge.create({ now: () => t, timers: fakeTimers() });
  b.hello(1, { tools });
  assert.strictEqual(b.status(1).connected, true);
  t += ClaudeBridge.TAB_GONE_MS + 1;
  assert.strictEqual(b.status(1).connected, false);
  assert.match((await b.call(1, "get_timeline")).error, /isn't connected/);
});

test("turning the link off ends waiting calls and polls", async () => {
  const b = ClaudeBridge.create({ timers: fakeTimers() });
  b.hello(1, { tools });
  const pending = b.call(1, "get_timeline");
  b.bye(1);
  assert.match((await pending).error, /stopped/);
  assert.strictEqual(b.status(1).connected, false);
});

test("a call nobody answers times out", async () => {
  const timers = fakeTimers();
  const b = ClaudeBridge.create({ timers });
  b.hello(1, { tools });
  const pending = b.call(1, "get_timeline", {}, { wait: 120000 });
  timers.fire(120000);
  assert.match((await pending).error, /didn't answer within 2 minutes/);
  assert.strictEqual(b.status(1).waiting, 0);
});

test("an empty poll resolves null after the wait", async () => {
  const timers = fakeTimers();
  const b = ClaudeBridge.create({ timers });
  b.hello(1, { tools });
  const poll = b.next(1, { wait: 5 });
  timers.fire(5);
  assert.strictEqual(await poll, null);
});

test("tool lists are cleaned: bad names, duplicates and schemas", () => {
  const out = ClaudeBridge.cleanTools([
    { name: "ok_tool", inputSchema: { type: "string" } }, { name: "ok_tool" }, { name: "Bad Name" }, null, { name: "x" }
  ]);
  assert.deepStrictEqual(out.map(t => t.name), ["ok_tool"]);
  assert.deepStrictEqual(out[0].inputSchema, { type: "object", properties: {} });
});

test("the MCP script answers initialize and lists its status tool", async () => {
  const init = await MCP.handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  assert.strictEqual(init.id, 1);
  assert.ok(init.result.serverInfo.name);
  assert.ok(init.result.capabilities.tools);
  const ping = await MCP.handle({ jsonrpc: "2.0", id: 2, method: "ping" });
  assert.deepStrictEqual(ping.result, {});
  const unknown = await MCP.handle({ jsonrpc: "2.0", id: 3, method: "nope" });
  assert.ok(unknown.error);
});

test("every plugin command names only tools that exist", () => {
  const fs = require("node:fs"), path = require("node:path");
  const dir = path.join(__dirname, "..", "claude-code-plugin", "commands");
  const mods = path.join(__dirname, "..", "modules");
  const known = new Set(["opencase_status"]);
  for (const f of fs.readdirSync(mods)) for (const m of fs.readFileSync(path.join(mods, f), "utf8").matchAll(/name: "([a-z0-9_]+)"/g)) known.add(m[1]);
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".md"));
  assert.ok(files.length >= 4);
  for (const f of files) {
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    assert.match(text, /^---\ndescription: .+\n/, f);
    const named = [...text.matchAll(/`([a-z]+_[a-z_]+)`/g)].map(m => m[1]);
    assert.ok(named.length, `${f} names no tools`);
    for (const n of named) assert.ok(known.has(n), `${f}: ${n} isn't a tool`);
  }
});

test("document resource addresses round-trip", () => {
  assert.strictEqual(MCP.docUri("Exhibit 3"), "opencase://document/Exhibit%203");
  assert.strictEqual(MCP.docUri("Discovery 2", 4), "opencase://document/Discovery%202/page/4");
  assert.deepStrictEqual(MCP.parseDocUri("opencase://document/Exhibit%203/page/2"), { ref: "Exhibit 3", page: 2 });
  assert.deepStrictEqual(MCP.parseDocUri(MCP.docUri("Answer")), { ref: "Answer", page: null });
  assert.strictEqual(MCP.parseDocUri("file:///etc/passwd"), null);
  assert.strictEqual(MCP.parseDocUri("opencase://document/%E0%A4%A"), null);
});
