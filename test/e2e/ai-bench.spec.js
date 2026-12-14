// AI settings → Tested models (#309): the test bench's best model for each feature, and Use fills in the model
const { test, expect, openApp } = require("./helpers");

test("AI settings lists the best tested model per feature, and Use fills in the model field", async ({ page }) => {
  await page.route("**/api/ai/bench", route => route.fulfill({ json: { runs: 2, features: [
    { feature: "Find response", best: { provider: "lmstudio", model: "qwen3-14b", pct: 92, perCall: 4.1 }, tried: [
      { provider: "lmstudio", model: "qwen3-14b", pct: 92, perCall: 4.1 }, { provider: "lmstudio", model: "gemma-3-4b", pct: 54, perCall: 1.2 }] },
  ] } }));
  await openApp(page);
  await page.evaluate(() => { openAiSettings(); });
  const bench = page.locator("#aiBench");
  await bench.locator("summary").click();
  await expect(bench).toContainText("Find response");
  await expect(bench).toContainText("qwen3-14b");
  await expect(bench).toContainText("gemma-3-4b (54%, 1.2s per call)");
  await bench.getByRole("button", { name: "Use qwen3-14b" }).click();
  await expect(page.locator("#aiModel")).toHaveValue("qwen3-14b");
});

test("with no test results, Tested models says how to run the test bench", async ({ page }) => {
  await page.route("**/api/ai/bench", route => route.fulfill({ json: { runs: 0, features: [] } }));
  await openApp(page);
  await page.evaluate(() => { openAiSettings(); });
  await page.locator("#aiBench summary").click();
  await expect(page.locator("#aiBench")).toContainText("npm run eval");
});
