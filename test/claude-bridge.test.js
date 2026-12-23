// Claude Code bridge queue (#612): calls wait for the open tab, results come back, a closed tab is reported.
const test = require("node:test");
const assert = require("node:assert");
const ClaudeBridge = require("../modules/claude-bridge");
const MCP = require("../claude-code-plugin/supersuit-mcp");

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
  const known = new Set(["supersuit_status"]);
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
  assert.strictEqual(MCP.docUri("Exhibit 3"), "supersuit://document/Exhibit%203");
  assert.strictEqual(MCP.docUri("Discovery 2", 4), "supersuit://document/Discovery%202/page/4");
  assert.deepStrictEqual(MCP.parseDocUri("supersuit://document/Exhibit%203/page/2"), { ref: "Exhibit 3", page: 2 });
  assert.deepStrictEqual(MCP.parseDocUri(MCP.docUri("Answer")), { ref: "Answer", page: null });
  assert.strictEqual(MCP.parseDocUri("file:///etc/passwd"), null);
  assert.strictEqual(MCP.parseDocUri("supersuit://document/%E0%A4%A"), null);
});

const Plugin = require("../claude-code-plugin/supersuit-mcp.js");
const { create: makeTools } = require("../modules/agent-tool-registry");

test("a short tool list for hosts that load every tool (#1326): core tools, find_tools and call_tool", () => {
  const tools = [
    { name: "get_case_overview", description: "The parties, court and counts.", inputSchema: { type: "object", properties: {} }, core: true },
    { name: "draft_motion_to_compel", description: "Drafts a motion to compel discovery responses.", inputSchema: { type: "object", properties: { requests: { type: "array", items: { type: "string" } } } }, edits: true },
    { name: "list_deadlines", description: "Every deadline with the rule it comes from.", inputSchema: { type: "object", properties: {} } },
    { name: "add_timeline_event", description: "Adds a fact to the chronology.", inputSchema: { type: "object", properties: { date: { type: "string" }, event: { type: "string" } }, required: ["event"] }, edits: true },
    { name: "mediation_prep", description: "A checklist before mediation.", inputSchema: { type: "object", properties: {} }, edits: true }
  ];
  const short = Plugin.shortList(tools);
  assert.deepStrictEqual(short.map(t => t.name), ["get_case_overview", "find_tools", "call_tool"]);
  assert.match(short[1].description, /has 5 tools/);
  assert.match(short[2].description, /change the case/);
  assert.match(Plugin.shortList(tools.filter(t => !t.edits))[2].description, /read the case only/);

  assert.strictEqual(Plugin.findTools(tools, "motion to compel")[0].name, "draft_motion_to_compel");
  assert.strictEqual(Plugin.findTools(tools, "what deadlines are coming")[0].name, "list_deadlines");
  assert.strictEqual(Plugin.findTools(tools, "add a fact to the chronology")[0].name, "add_timeline_event");
  assert.strictEqual(Plugin.findTools(tools, "mediation_prep")[0].name, "mediation_prep");
  assert.deepStrictEqual(Plugin.findTools(tools, "the and of"), []);
  assert.deepStrictEqual(Plugin.findTools(tools, "zebra"), []);
  assert.strictEqual(Plugin.findTools(tools, "deadline motion fact mediation", 2).length, 2);
});

test("which hosts get the short list (#1326)", async () => {
  const env = process.env.SUPERSUIT_TOOLS;
  try {
    delete process.env.SUPERSUIT_TOOLS;
    await Plugin.handle({ id: 1, method: "initialize", params: { clientInfo: { name: "claude-code" } } });
    assert.strictEqual(Plugin.wantShort(500), false);
    const other = await Plugin.handle({ id: 2, method: "initialize", params: { clientInfo: { name: "some-desktop-app" } } });
    assert.strictEqual(Plugin.wantShort(500), true);
    assert.strictEqual(Plugin.wantShort(40), false);
    assert.match(other.result.instructions, /find_tools/);
    process.env.SUPERSUIT_TOOLS = "all";
    assert.strictEqual(Plugin.wantShort(500), false);
    process.env.SUPERSUIT_TOOLS = "short";
    assert.strictEqual(Plugin.wantShort(3), true);
  } finally {
    if (env === undefined) delete process.env.SUPERSUIT_TOOLS; else process.env.SUPERSUIT_TOOLS = env;
  }
});

test("the tab's core mark survives the server's cleaning", () => {
  const out = ClaudeBridge.cleanTools([{ name: "read_pages", description: "x", core: true }, { name: "other_tool", description: "y", core: 0 }]);
  assert.strictEqual(out[0].core, true);
  assert.strictEqual("core" in out[1], false);
});

test("an error that says \"undefined\" says an argument was left out instead (#1326)", async () => {
  const T = makeTools();
  T.register({ name: "mark_notice", description: "Marks a notice done.", parameters: { type: "object", properties: { id: { type: "string" }, done: { type: "boolean" } } }, edits: true, run: async args => ({ result: { error: `No notice ${args.id}.` }, step: `No notice ${args.id}.` }) });
  T.register({ name: "plain_error", description: "x", parameters: { type: "object", properties: {} }, run: async () => ({ error: "Write the note first." }) });
  T.register({ name: "quoted", description: "x", parameters: { type: "object", properties: { card: { type: "string" } } }, run: async args => ({ error: `No card "${args.card}" on the board.` }) });
  const a = await T.call("mark_notice", {}, { run: { mode: "agent" } });
  assert.strictEqual(a.result.error, "No notice (not given). An argument was left out. This tool takes: id, done.");
  assert.strictEqual(a.step.text, "No notice (not given).");
  assert.strictEqual((await T.call("plain_error", {})).result.error, "Write the note first.");
  assert.strictEqual((await T.call("quoted", {})).result.error, 'No card "(not given)" on the board. An argument was left out. This tool takes: card.');
  assert.strictEqual(T.missingArg("Rent was undefinedly late."), "Rent was undefinedly late.");
});

test("a poll whose tab went away doesn't swallow the next call (#1326)", async () => {
  const B = ClaudeBridge.create();
  B.hello(7, { tools: [{ name: "get_timeline", description: "x" }] });
  // The old tab's poll, then the tab reloads: the server drops the poll
  const old = B.next(7, { wait: 5000 });
  assert.strictEqual(B.drop(7, old), true);
  assert.strictEqual(await old, null);
  assert.strictEqual(B.drop(7, old), false);
  // The call waits for the new tab's poll instead of going to the dead one
  const answer = B.call(7, "get_timeline", {}, { wait: 5000 });
  assert.strictEqual(B.status(7).waiting, 1);
  const got = await B.next(7, { wait: 5000 });
  assert.strictEqual(got.name, "get_timeline");
  // Handed over just as the connection closed: it goes back to the front, and the next poll gets it
  assert.strictEqual(B.giveBack(7, got.id), true);
  assert.strictEqual(B.status(7).waiting, 1);
  const again = await B.next(7, { wait: 5000 });
  assert.strictEqual(again.id, got.id);
  B.result(7, again.id, { total: 3 });
  assert.deepStrictEqual(await answer, { total: 3 });
  assert.strictEqual(B.giveBack(7, got.id), false);
  // Given back while another poll is already waiting: that poll gets it at once
  const second = B.call(7, "get_timeline", {}, { wait: 5000 });
  const first = await B.next(7, { wait: 5000 });
  const live = B.next(7, { wait: 5000 });
  B.giveBack(7, first.id);
  assert.strictEqual((await live).id, first.id);
  B.result(7, first.id, { ok: 1 });
  assert.deepStrictEqual(await second, { ok: 1 });
});

test("an argument the tool doesn't have is named in the result (#1326)", async () => {
  const T = makeTools();
  T.register({ name: "find_words", description: "x", parameters: { type: "object", properties: { query: { type: "string" } } }, run: async args => (args.query ? { hits: 2 } : { error: "Give the words to look for." }) });
  T.register({ name: "no_args", description: "x", parameters: { type: "object", properties: {} }, run: async () => ({ ok: true }) });
  assert.strictEqual((await T.call("find_words", { words: "goose" })).result.error, "Give the words to look for. This tool takes: query. (Not one of them: words.)");
  assert.deepStrictEqual((await T.call("find_words", { query: "goose", page: 2, exhibit: "1" })).result, { hits: 2, ignoredArguments: "page, exhibit aren't arguments of this tool, so they were left out. This tool takes: query." });
  assert.deepStrictEqual((await T.call("find_words", { query: "goose" })).result, { hits: 2 });
  assert.deepStrictEqual((await T.call("no_args", { x: 1 })).result, { ok: true });
  assert.deepStrictEqual(T.noteArgs([1, 2], { x: 1 }, { properties: {} }), [1, 2]);
});

test("the plugin reads what was set up under the project's earlier name", () => {
  // the old document address, and the old name of the status tool, are still understood
  assert.deepStrictEqual(MCP.parseDocUri("opencase://document/Exhibit%203/page/2"), { ref: "Exhibit 3", page: 2 });
  assert.strictEqual(MCP.docUri("Exhibit 3"), "supersuit://document/Exhibit%203");
  const fs = require("fs"), path = require("path");
  const src = fs.readFileSync(path.join(__dirname, "..", "claude-code-plugin", "supersuit-mcp.js"), "utf8");
  for (const kept of ["OPENCASE_${name}", '".opencase"', '"opencase_status"']) assert.ok(src.includes(kept), kept);
  const market = JSON.parse(fs.readFileSync(path.join(__dirname, "..", ".claude-plugin", "marketplace.json"), "utf8"));
  assert.deepStrictEqual([market.name, market.plugins[0].name], ["supersuit", "supersuit"]);
  const mcp = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "claude-code-plugin", ".mcp.json"), "utf8"));
  assert.ok(fs.existsSync(path.join(__dirname, "..", "claude-code-plugin", mcp.mcpServers.supersuit.args[0].replace("${CLAUDE_PLUGIN_ROOT}/", ""))));
});
