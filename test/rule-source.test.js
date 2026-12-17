const test = require("node:test");
const assert = require("node:assert");
const RuleSource = require("../modules/rule-source");
const AgentTools = require("../modules/agent-tool-registry");

const fl = { caseInfo: { jurisdiction: "FL" } };

test("a Georgia case uses Georgia's rules with no note", () => {
  const r = RuleSource.forCase({ caseInfo: { jurisdiction: "GA" } });
  assert.strictEqual(r.law, "GA");
  assert.strictEqual(r.borrowed, false);
  assert.strictEqual(RuleSource.note({ caseInfo: { jurisdiction: "GA" } }), "");
});

test("a federal case uses the federal rules with no note", () => {
  assert.strictEqual(RuleSource.note({ caseInfo: { jurisdiction: "US" } }), "");
});

test("a case in another state borrows the federal rules and says so", () => {
  const r = RuleSource.forCase(fl);
  assert.strictEqual(r.law, "US");
  assert.strictEqual(r.borrowed, true);
  assert.match(RuleSource.note(fl), /federal rules/);
  assert.match(RuleSource.note(fl), /before you file/);
});

test("a feature that supports only the federal rules notes a Georgia case too", () => {
  assert.notStrictEqual(RuleSource.note({ caseInfo: { jurisdiction: "GA" } }, ["US"]), "");
});

test("the agent tool registry adds the note to a rules tool's result", async () => {
  const reg = AgentTools.create ? AgentTools.create() : AgentTools;
  const name = "rule_source_probe_" + Date.now();
  reg.register({ name, description: "probe", parameters: { type: "object", properties: {} }, edits: false, rules: ["US", "GA"], run: async () => ({ result: { ok: true } }) });
  const out = await reg.call(name, {}, { caseData: fl });
  assert.match(out.result.rulesNote, /federal rules/);
  const ga = await reg.call(name, {}, { caseData: { caseInfo: { jurisdiction: "GA" } } });
  assert.strictEqual(ga.result.rulesNote, undefined);
});
