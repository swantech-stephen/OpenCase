// AI settings → Model for each job: each kind of AI work asks LM Studio for the model picked for it
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("each job's requests ask for the model picked for it, and the rest use the main model", async ({ page }) => {
  await page.route("**/api/ai/bench", route => route.fulfill({ json: { runs: 1, features: [
    { feature: "Find response", best: { provider: "lmstudio", model: "qwen3-30b", pct: 95, perCall: 6 }, tried: [{ provider: "lmstudio", model: "qwen3-30b", pct: 95, perCall: 6 }] }
  ] } }));
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => startEmptyCase());

  await page.evaluate(() => { openAiSettings(); });
  await page.fill("#aiModel", "main-model");
  await page.locator("#aiJobs summary").click();
  await page.fill("#aiJob-agent", "big-agent-model");
  await page.fill("#aiJob-testimony", "small-fast-model");
  // The test bench's best model for a job fills that job's field
  await page.locator("#aiBench summary").click();
  await page.locator("#aiBench").getByRole("button", { name: "Pick qwen3-30b for Find response" }).click();
  await expect(page.locator("#aiJob-find")).toHaveValue("qwen3-30b");
  await expect(page.locator("#aiModel")).toHaveValue("main-model");
  if (process.env.SHOT) await page.locator("#aiJobs").screenshot({ path: process.env.SHOT });
  await page.locator("#aiSettingsForm").getByRole("button", { name: "Save" }).click();
  await expect.poll(() => page.evaluate(() => activeAiModel())).toBe("main-model");

  // The chat agent uses its model
  model.script = () => sse.text("Hello.");
  await page.click("#chatLauncher");
  await page.fill("#chatInput", "Hi");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });
  expect([...new Set(model.requests.filter(b => !b.response_format).map(b => b.model))]).toEqual(["big-agent-model"]);

  // Splitting testimony uses its model; a job left blank uses the main model
  const before = model.requests.length;
  await page.evaluate(async () => {
    await streamFetchJSON({ model: MODEL_NAME, messages: [{ role: "user", content: "x" }], response_format: { type: "json_schema", json_schema: { name: "t", schema: { type: "object" } } } }, "Split testimony");
    await streamFetchJSON({ model: MODEL_NAME, messages: [{ role: "user", content: "x" }], response_format: { type: "json_schema", json_schema: { name: "t", schema: { type: "object" } } } }, "Drafting a letter");
  });
  expect(model.requests.slice(before).map(b => b.model)).toEqual(["small-fast-model", "main-model"]);

  // Saved with the AI settings, so it holds after a reload
  await page.reload();
  await page.waitForFunction(() => window.aiSettings && window.jobModelFor);
  await expect.poll(() => page.evaluate(() => [jobModelFor("Finding the response to RFA 1"), jobModelFor("Chat", "subagent")])).toEqual(["qwen3-30b", "main-model"]);
});
