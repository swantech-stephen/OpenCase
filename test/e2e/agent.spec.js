// Chat agent (issue #80), against a scripted fake model: one action shows as a step and changes the case
const { test, expect, openApp, readFixture, fakeModel, sse } = require("./helpers");

test("Agent mode re-analyzes an exhibit and shows the step", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(async legacy => { await idbKeyval.set(caseStorageKey, { caseData: legacy }); }, readFixture("legacy-case.json"));
  await openApp(page);

  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = toolResults => toolResults === 0
    ? sse.toolCalls([["reanalyze_exhibit", { exhibitId: "Exhibit 2", pages: [1] }]])
    : sse.text("Done. Exhibit 2 shows the invoice was paid on May 1.");
  await page.fill("#chatInput", "Re-check exhibit 2");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });

  expect(model.requests.find(r => !r.response_format).tools.map(t => t.function.name)).toContain("reanalyze_exhibit");
  await expect(page.locator("#chatMessages .chat-step")).toHaveText([/^Re-analyzed Exhibit 2 \(page 1\)/]);
  await expect(page.locator("#chatMessages")).toContainText("paid on May 1");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[1].description)).toMatch(/Acme/);
});
