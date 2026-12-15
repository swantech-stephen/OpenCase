// AI usage meter (issue #366)
const test = require("node:test");
const assert = require("node:assert");
const AiUsage = require("../modules/ai-usage");
const AIProviders = require("../modules/ai-providers");

test("calls are counted by feature, priced from the table, and free on LM Studio", () => {
  let s = null;
  s = AiUsage.record(s, { feature: "Find response: RFA 3", provider: "openai", model: "gpt-4o", inTok: 1_000_000, outTok: 100_000, at: "2026-12-02T10:00:00Z" });
  s = AiUsage.record(s, { feature: "Find response: RFA 4", provider: "openai", model: "gpt-4o", inTok: 1_000_000, outTok: 100_000, at: "2026-12-03T10:00:00Z" });
  s = AiUsage.record(s, { feature: "Chat", provider: "lmstudio", model: "gemma", inTok: 500, outTok: 50, at: "2026-12-03T10:00:00Z", estimated: true });
  s = AiUsage.record(s, { feature: "Chat", provider: "anthropic", model: "claude-x", inTok: 10, outTok: 10, at: "2026-12-03T10:00:00Z" });
  const prices = AiUsage.parsePrices("# per million\ngpt-4o = 2.50 / 10\nnot a line");
  const t = AiUsage.summary(s, prices, { month: "2026-12" });
  assert.equal(t.calls, 4);
  assert.equal(t.rows[0].feature, "Find response");
  assert.equal(t.rows[0].calls, 2);
  assert.equal(Math.round(t.cost * 100) / 100, 7);         // 2 × (2.50 + 1.00)
  assert.equal(t.unpriced, 1);                              // anthropic has no price line
  assert.equal(t.estimated, 1);
  assert.equal(AiUsage.overCap(s, prices, 5, "2026-12"), true);
  assert.equal(AiUsage.overCap(s, prices, 0, "2026-12"), false);
  assert.equal(AiUsage.overCap(s, prices, 50, "2026-12"), false);
});

test("an estimate uses the feature's past average, and money reads plainly", () => {
  let s = AiUsage.record(null, { feature: "Mock trial — opening", provider: "openai", model: "gpt-4o", inTok: 4000, outTok: 1000 });
  const prices = AiUsage.parsePrices("gpt-4o = 2.5 / 10");
  const e = AiUsage.estimate(s, prices, { feature: "Mock trial", calls: 100, provider: "openai", model: "gpt-4o" });
  assert.equal(e.fromHistory, true);
  assert.equal(e.inTok, 400000);
  assert.equal(AiUsage.money(e.cost), "$2.00");
  assert.equal(AiUsage.estimate(s, prices, { feature: "Mock trial", calls: 5, provider: "lmstudio" }).cost, 0);
  assert.equal(AiUsage.money(0.004), "<$0.01");
  assert.equal(AiUsage.money(null), "");
});

test("tokens are estimated from text and images, and providers' own counts are read", () => {
  assert.equal(AiUsage.estimateTokens("abcdefgh"), 2);
  assert.ok(AiUsage.tokensOf([{ role: "user", content: [{ type: "text", text: "abcd" }, { type: "image_url", image_url: { url: "x" } }] }]) > 765);
  assert.deepEqual(AIProviders.usageOf("openai", { usage: { prompt_tokens: 12, completion_tokens: 3 } }), { in: 12, out: 3 });
  assert.deepEqual(AIProviders.usageOf("anthropic", { usage: { input_tokens: 7, output_tokens: 2 } }), { in: 7, out: 2 });
  assert.deepEqual(AIProviders.usageOf("gemini", { usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 1 } }), { in: 5, out: 1 });
  assert.equal(AIProviders.usageOf("openai", {}), null);
});

test("callProvider passes the provider's counts to onUsage", async () => {
  let got = null;
  const fetchImpl = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: "hi" } }], usage: { prompt_tokens: 9, completion_tokens: 1 } }), json: async () => ({ choices: [{ message: { content: "hi" } }], usage: { prompt_tokens: 9, completion_tokens: 1 } }), headers: { get: () => null } });
  const text = await AIProviders.callProvider({ provider: "openai", settings: { model: "gpt-4o" }, apiKey: "k", payload: { messages: [{ role: "user", content: "x" }] }, fetchImpl, onUsage: u => { got = u; } });
  assert.equal(text, "hi");
  assert.deepEqual(got, { in: 9, out: 1 });
});

test("a dated or tagged model id uses its base model's price, but a longer model name doesn't", () => {
  const prices = AiUsage.parsePrices("claude-sonnet-4-5 = 3 / 15\ngpt-4o = 2.5 / 10\nqwen3 = 0 / 0");
  assert.deepEqual(AiUsage.priceFor(prices, "anthropic", "claude-sonnet-4-5-20250929"), { in: 3, out: 15 });
  assert.deepEqual(AiUsage.priceFor(prices, "openai", "gpt-4o-2024-08-06"), { in: 2.5, out: 10 });
  assert.deepEqual(AiUsage.priceFor(prices, "ollama", "qwen3:latest"), { in: 0, out: 0 });
  assert.equal(AiUsage.priceFor(prices, "openai", "gpt-4o-mini"), null, "mini is a different model");
});
