// Run with: npm test
// The AI test bench (dev tools/ai-eval.js) without a model: the expected answers score full marks, so the tasks
// haven't drifted from the app's code, and a careless model (reworded quotes, wrong rulings) loses points.
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("child_process");
const path = require("path");

const run = flag => execFileSync(process.execPath, [path.join(__dirname, "..", "dev tools", "ai-eval.js"), flag, "--no-report"], { encoding: "utf8" });

test("with the expected answers every task scores full marks", () => {
  const out = run("--mock");
  const [, score, total] = out.match(/Overall (\d+)\/(\d+)/);
  assert.equal(score, total, out);
  assert.match(out, /Find response: \d+\/\d+ \(100%\)/);
});

test("a careless model loses points on every quote-checking and judgement task", () => {
  const out = run("--mock-bad");
  for (const id of ["find-response", "filing-check", "brief-claims", "motion-cites", "trial-rulings", "answer-harbor"]) {
    assert.match(out, new RegExp(`MISS ${id}:`), `${id} should lose points:\n${out}`);
  }
});
