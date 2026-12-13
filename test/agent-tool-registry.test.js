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
