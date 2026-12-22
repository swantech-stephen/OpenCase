const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../modules/agent-tool-registry");

test("a registered tool is offered by mode: read-only in Chat, edits only in Agent, and subagents only when allowed", () => {
  const r = create();
  r.register({ name: "check_privilege", description: "Lists possible privilege.", edits: false, run: async () => ({}) });
  r.register({ name: "find_responses", description: "Finds responses.", guide: "Use it for missing responses.", run: async () => ({}) });
  r.register({ name: "ingest_complaint", description: "Reads the complaint.", subagents: false, run: async () => ({}) });
  const names = s => s.map(t => t.function.name);
  assert.deepEqual(names(r.schemas("chat").read), ["check_privilege"]);
  assert.deepEqual(names(r.schemas("chat").actions), []);
  assert.deepEqual(names(r.schemas("agent").actions), ["find_responses", "ingest_complaint"]);
  assert.deepEqual(names(r.schemas("agent", { subagent: true }).actions), ["find_responses"]);
  assert.deepEqual(r.guideLines(), ["- find_responses: Use it for missing responses."]);
});

test("a bad definition is refused when it is registered", () => {
  const r = create();
  assert.throws(() => r.register({ name: "Bad Name", description: "x", run: () => {} }), /snake_case/);
  assert.throws(() => r.register({ name: "no_run", description: "x" }), /run/);
  assert.throws(() => r.register({ name: "no_description", run: () => {} }), /description/);
});

test("call parses arguments, refuses edits outside Agent mode and turns a thrown error into a result for the model", async () => {
  const r = create();
  r.register({ name: "echo", description: "Echo.", run: async args => ({ result: { got: args.x }, step: { text: "Echoed" } }) });
  r.register({ name: "boom", description: "Fails.", edits: false, run: async () => { throw new Error("No complaint uploaded."); } });
  assert.deepEqual(await r.call("echo", '{"x":2}', { run: { mode: "agent" } }), { result: { got: 2 }, step: { text: "Echoed" } });
  assert.match((await r.call("echo", {}, { run: { mode: "chat" } })).result.error, /Agent mode/);
  assert.deepEqual(await r.call("boom", {}, { run: { mode: "chat" } }), { result: { error: "No complaint uploaded." } });
  assert.match((await r.call("echo", "{not json", { run: { mode: "agent" } })).result.error, /JSON/);
  assert.match((await r.call("nope", {}, {})).result.error, /Unknown tool/);
});

test("a tool that can change the case but asks first also reads in Ask mode; its changes are refused there", async () => {
  const r = create();
  const data = { notes: [] };
  const ctxFor = mode => ({ run: { mode }, claimEdit: () => (mode === "agent" ? null : "Actions are only available in Agent mode. Ask the user to switch the chat to Agent."), fail: error => ({ result: { error } }) });
  r.register({ name: "notes", description: "The notes; with text, adds one.", guide: "notes lists or adds notes.", parameters: { type: "object", properties: { text: { type: "string" } } },
    run: async (args, ctx) => { if (args.text) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); data.notes.push(args.text); } return { result: { notes: data.notes.slice() } }; } });
  r.register({ name: "wipe", description: "Removes every note.", guide: "wipe removes notes.", run: async () => { data.notes.length = 0; return { result: { ok: true } }; } });
  r.register({ name: "ask_first", description: "Opens a dialog.", subagents: false, run: async (a, ctx) => { ctx.claimEdit(); return { result: {} }; } });
  r.register({ name: "kept_out", description: "Keeps suggestions.", reads: false, run: async (a, ctx) => { ctx.claimEdit(); return { result: {} }; } });
  assert.deepEqual(r.all().map(t => [t.name, t.reads]), [["notes", true], ["wipe", false], ["ask_first", false], ["kept_out", false]]);

  // Ask mode: reading works, a change is refused and nothing changes
  assert.deepEqual((await r.call("notes", {}, ctxFor("chat"))).result, { notes: [] });
  assert.match((await r.call("notes", { text: "x" }, ctxFor("chat"))).result.error, /Agent mode/);
  assert.deepEqual(data.notes, []);
  // The ones that don't ask first, open a dialog or are kept out stay Agent-only
  for (const name of ["wipe", "ask_first", "kept_out"]) assert.match((await r.call(name, {}, ctxFor("chat"))).result.error, /Agent mode/, name);
  // Agent mode is as before
  assert.deepEqual((await r.call("notes", { text: "x" }, ctxFor("agent"))).result, { notes: ["x"] });

  // What each mode is offered
  const ask = r.schemas("chat"), agent = r.schemas("agent");
  assert.deepEqual(ask.read.map(t => t.function.name), ["notes"]);
  assert.match(ask.read[0].function.description, /Ask mode: it can look, not change anything/);
  assert.deepEqual(ask.actions, []);
  assert.deepEqual(agent.read, []);
  assert.deepEqual(agent.actions.map(t => t.function.name), ["notes", "wipe", "ask_first", "kept_out"]);
  assert.doesNotMatch(agent.actions[0].function.description, /Ask mode/);
  assert.deepEqual(r.guideLines("chat"), ["- notes: notes lists or adds notes."]);
  assert.equal(r.guideLines("agent").length, 2);
});
