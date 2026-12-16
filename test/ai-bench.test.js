// Run with: npm test
// AIBench.suggest: the best tested model for each AI feature, from the test bench's results.
const test = require("node:test");
const assert = require("node:assert/strict");
const AIBench = require("../modules/ai-bench");

test("each feature's best model: highest score, then fastest; a model's latest run counts", () => {
  const out = AIBench.suggest([
    { at: "2026-12-01", provider: "lmstudio", model: "small", features: { "Find response": { score: 5, total: 10, seconds: 4, calls: 4 }, "Ingest discovery": { score: 9, total: 10, seconds: 2, calls: 2 } } },
    { at: "2026-12-02", provider: "lmstudio", model: "big", features: { "Find response": { score: 9, total: 10, seconds: 40, calls: 4 }, "Ingest discovery": { score: 9, total: 10, seconds: 20, calls: 2 } } },
    { at: "2026-12-03", provider: "lmstudio", model: "small", features: { "Find response": { score: 6, total: 10, seconds: 4, calls: 4 } } },
    { at: "2026-12-04", features: { "Bad": { score: 0, total: 0 } } },
    null,
  ]);
  const by = Object.fromEntries(out.features.map(f => [f.feature, f]));
  assert.equal(by["Find response"].best.model, "big");
  assert.equal(by["Find response"].tried.find(t => t.model === "small").pct, 60);
  assert.equal(by["Ingest discovery"].best.model, "small"); // same score, faster
  assert.equal(by["Ingest discovery"].best.perCall, 1);
  assert.ok(!by.Bad);
  assert.deepEqual(AIBench.suggest(undefined), { features: [], runs: 0 });
});

test("the agreement rate (Second reading's comparison) is reported when the run measured it", () => {
  const out = AIBench.suggest([{ at: "2026-12-05", model: "m", features: { "Find response": { score: 8, total: 10, agree: 3, checked: 4, seconds: 4, calls: 4 }, "Ingest": { score: 1, total: 1 } } }]);
  const by = Object.fromEntries(out.features.map(f => [f.feature, f]));
  assert.equal(by["Find response"].best.agreePct, 75);
  assert.equal(by.Ingest.best.agreePct, null);
});
