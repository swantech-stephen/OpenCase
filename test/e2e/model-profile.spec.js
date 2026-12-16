// Model profiles (#574): a context size typed in AI settings sizes each request: fewer tools offered, and a long
// tool result cut to what the window can take.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("a small context size in AI settings offers fewer tools and cuts long tool results", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    const long = Array.from({ length: 900 }, (_, i) => `Line ${i + 1}: the landlord said the repairs would be done by Friday.`).join("\n");
    CaseDocs.add(caseData, { name: "notes.txt", userDescription: "Long notes", pages: [{ rawText: long }] }, "exhibit");
    saveCaseState();
  });

  await page.evaluate(() => { openAiSettings(); });
  await expect(page.locator("#modelProfileNote")).toContainText("isn't known");
  await page.fill("#modelContextSize", "8192");
  await expect(page.locator("#modelProfileNote")).toHaveText("Context 8,192 tokens (small, as you set it): each request offers up to 8 tools, and a tool's result is cut at 5,000 characters.");
  await page.locator("#aiSettingsForm").getByRole("button", { name: "Save" }).click();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  expect(await page.evaluate(() => modelContextOverride())).toBe(8192);

  let toolsOffered = 0, toolResult = "";
  model.script = (toolResults, body) => {
    if (toolResults === 0) { toolsOffered = body.tools.length; return sse.toolCalls([["read_pages", { document: "Exhibit 1", pages: [1] }]]); }
    toolResult = body.messages.filter(m => m.role === "tool").pop().content;
    return sse.text("Done.");
  };
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  await page.fill("#chatInput", "Read the notes in Exhibit 1");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });
  // Up to 8 picked, plus find_tools to load the others
  expect(toolsOffered).toBeLessThanOrEqual(9);
  expect(toolsOffered).toBeGreaterThan(0);
  expect(toolResult.length).toBeLessThan(5200);
  expect(toolResult).toContain("[cut:");

  // Cleared, the usual sizes come back
  await page.evaluate(() => { openAiSettings(); });
  await expect(page.locator("#modelContextSize")).toHaveValue("8192");
  await page.fill("#modelContextSize", "");
  await expect(page.locator("#modelProfileNote")).toContainText("isn't known");
  await page.locator("#aiSettingsForm").getByRole("button", { name: "Save" }).click();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  expect(await page.evaluate(() => modelContextOverride())).toBe(0);
});
