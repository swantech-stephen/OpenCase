const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/model-profile.js");

test("a request is sized from the model's context window", () => {
  assert.deepStrictEqual(P.profile(0), { tokens: 0, source: "unknown", size: "unknown", tools: 16, resultChars: 14000 });
  const small = P.profile(4096);
  assert.deepStrictEqual([small.size, small.tools, small.resultChars], ["small", 6, 2500]);
  const eight = P.profile(8192);
  assert.deepStrictEqual([eight.size, eight.tools, eight.resultChars], ["small", 8, 5000]);
  const medium = P.profile(16384);
  assert.deepStrictEqual([medium.size, medium.tools, medium.resultChars], ["medium", 16, 10000]);
  const large = P.profile(131072);
  assert.deepStrictEqual([large.size, large.tools, large.resultChars], ["large", 16, 14000]);
  // A tool result never takes more than a fifth of the window
  [4096, 8192, 12000, 16384, 32768].forEach(t => assert.ok(P.profile(t).resultChars <= Math.max(2500, t * P.CHARS_PER_TOKEN * 0.2), String(t)));
});

test("a size typed in AI settings wins over the model's, and bad sizes are ignored", () => {
  assert.strictEqual(P.profile(32768, { override: "8,192" }).tokens, 8192);
  assert.strictEqual(P.profile(32768, { override: "8,192" }).source, "typed");
  assert.strictEqual(P.profile(0, { override: 200000 }).size, "large");
  assert.strictEqual(P.cleanTokens("12"), 0);
  assert.strictEqual(P.cleanTokens("abc"), 0);
  assert.strictEqual(P.cleanTokens(" 16 384 "), 16384);
  assert.strictEqual(P.profile(8192, { override: "" }).source, "model");
});

test("the tools offered follow the profile unless the person set their own limit", () => {
  assert.strictEqual(P.toolsFor(16, 16, P.profile(8192)), 8);
  assert.strictEqual(P.toolsFor(16, 16, P.profile(0)), 16);
  assert.strictEqual(P.toolsFor(24, 16, P.profile(8192)), 24);
  assert.strictEqual(P.toolsFor(Infinity, 16, P.profile(8192)), Infinity);
  assert.match(P.describe(P.profile(8192)), /Context 8,192 tokens \(small, as the model reports it\): each request offers up to 8 tools, and a tool's result is cut at 5,000 characters\./);
  assert.match(P.describe(P.profile(0)), /isn't known/);
});
