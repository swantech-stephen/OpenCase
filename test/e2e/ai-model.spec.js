// The model chosen in AI settings is the one every AI call asks for, the chat included, and it survives a reload
const { test, expect, openApp, fixture, fakeModel, sse } = require("./helpers");

test("the chat and document AI calls use the model picked in AI settings", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => startEmptyCase());

  await page.evaluate(() => { openAiSettings(); });
  await page.fill("#aiModel", "qwen/qwen3-14b");
  await page.locator("#aiSettingsForm").getByRole("button", { name: "Save" }).click();
  await expect.poll(() => page.evaluate(() => activeAiModel())).toBe("qwen/qwen3-14b");

  model.script = () => sse.text("Hello from the chosen model.");
  await page.click("#chatLauncher");
  await page.fill("#chatInput", "Hi");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });
  const chatModels = model.requests.filter(b => !b.response_format).map(b => b.model);
  expect(chatModels.length).toBeGreaterThan(0);
  expect([...new Set(chatModels)]).toEqual(["qwen/qwen3-14b"]);

  // A document's AI call (Analyze) asks for it too
  await page.setInputFiles("#fileInput", fixture("notes.txt"));
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1, null, { timeout: 20_000 });
  const before = model.requests.length;
  await page.locator(".exhibit-card").first().getByRole("button", { name: /Analyze/ }).first().click();
  await expect.poll(() => model.requests.length).toBeGreaterThan(before);
  expect([...new Set(model.requests.slice(before).map(b => b.model))]).toEqual(["qwen/qwen3-14b"]);

  // And after a reload
  await page.reload();
  await page.waitForFunction(() => window.aiSettings && window.activeAiModel);
  await expect.poll(() => page.evaluate(() => activeAiModel())).toBe("qwen/qwen3-14b");
});

test("LM Studio on another machine: the address in AI settings is where every AI call goes, after a reload too", async ({ page }) => {
  await fakeModel(page); // still answers localhost, which must no longer be called
  const remote = [];
  await page.route(/http:\/\/192\.168\.1\.20:1234\//, async route => {
    const url = route.request().url();
    // The model list, and the same list with each model's loaded context (asked of this machine too, not localhost)
    if (url.endsWith("/v1/models") || url.endsWith("/api/v0/models")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[{"id":"qwen/qwen3-14b"}]}' });
    remote.push(url);
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text("Hello from the other machine.") });
  });
  await openApp(page);
  await page.evaluate(() => startEmptyCase());

  await page.evaluate(() => { openAiSettings(); });
  await expect(page.locator("#aiUrlField .field-label")).toHaveText("LM Studio address");
  await page.fill("#aiBaseUrl", "192.168.1.20:1234");
  await page.fill("#aiModel", "qwen/qwen3-14b");
  await page.click("#aiTest");
  await expect(page.locator("#aiTestResult")).toHaveText("Connected. 1 models available.");
  await page.locator("#aiSettingsForm").getByRole("button", { name: "Save" }).click();
  await expect.poll(() => page.evaluate(() => LM_STUDIO_URL)).toBe("http://192.168.1.20:1234/v1/chat/completions");

  await page.click("#chatLauncher");
  await page.fill("#chatInput", "Hi");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });
  expect(remote).toEqual(["http://192.168.1.20:1234/v1/chat/completions"]);
  await expect(page.locator("#chatMessages")).toContainText("Hello from the other machine.");

  await page.reload();
  await page.waitForFunction(() => window.aiSettings && window.LM_STUDIO_URL);
  await expect.poll(() => page.evaluate(() => LM_STUDIO_URL)).toBe("http://192.168.1.20:1234/v1/chat/completions");
  await expect(page.locator("#aiStatus")).toHaveText("AI: connected");
});
