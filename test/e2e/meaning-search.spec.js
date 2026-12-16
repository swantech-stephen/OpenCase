// Search by meaning (#450): an embedding model in LM Studio (a fake here) indexes the case's pages, the search box's
// By meaning toggle finds a page by what it means, and Enter opens it in the page viewer.
const { test, expect, openApp, fakeModel } = require("./helpers");

// A tiny fake embedding: one dimension per topic, so "water in the ceiling" lands on the leak page
const vectorFor = text => {
  const t = String(text).toLowerCase();
  return [/leak|water|ceiling|drip/.test(t) ? 1 : 0, /paid|invoice|check|money/.test(t) ? 1 : 0, 0.05];
};

test("search by meaning: indexes the pages, finds one by meaning and opens it", async ({ page }) => {
  await fakeModel(page);
  let embedded = 0;
  await page.route(/localhost:1234\/v1\/embeddings/, async route => {
    const body = JSON.parse(route.request().postData());
    embedded += body.input.length;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: body.input.map((t, i) => ({ index: i, embedding: vectorFor(t) })), usage: { prompt_tokens: 10, total_tokens: 10 } }) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.documents = [{ id: "Exhibit 1", tags: ["evidence"], pages: [
      { rawText: "Invoice 1042 was paid in full by check number 5511 on April 2." },
      { rawText: "By May the stain had spread and it dripped onto the kitchen floor every night." },
      { rawText: "Photos of the back yard fence taken during the June visit." }
    ] }];
    normalizeCaseData(); saveCaseState(); renderAll();
    aiSettings.config.lmstudio = { ...(aiSettings.config.lmstudio || {}), embedModel: "fake-embed" };
  });

  await page.keyboard.press("Control+f");
  const toggle = page.locator("#caseSearch .case-search-meaning");
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.fill("#caseSearchInput", "water coming through the ceiling");
  // The first search starts indexing; the next one finds the page with none of those words
  await expect.poll(() => page.evaluate(async () => (await meaningStatus()).missing), { timeout: 10_000 }).toBe(0);
  await page.fill("#caseSearchInput", "water coming through the ceiling ");
  await page.locator("#caseSearchInput").press("End");
  await page.evaluate(() => runCaseSearch());
  const first = page.locator("#caseSearchResults .case-search-row").first();
  await expect(first.locator(".case-search-where")).toHaveText("Exhibit 1, Pg 2");
  await expect(first).toContainText("dripped onto the kitchen floor");
  await page.locator("#caseSearchInput").press("Enter");
  await expect(page.locator("dialog.page-viewer")).toBeVisible();

  // Text that didn't change isn't sent again
  const before = embedded;
  await page.evaluate(() => updateMeaningIndex());
  expect(embedded).toBe(before);

  // The agents get the same search as a tool
  const r = await page.evaluate(async () => (await AgentTools.get("search_meaning").run({ query: "was the bill paid" })).result);
  expect(r.hits[0].page).toBe("Exhibit 1, Pg 1");
});

test("search by meaning is off without an embedding model: no toggle, and the tool says to use word search", async ({ page }) => {
  await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); renderAll(); });
  await page.keyboard.press("Control+f");
  await expect(page.locator("#caseSearch .case-search-meaning")).toBeHidden();
  const r = await page.evaluate(async () => (await AgentTools.get("search_meaning").run({ query: "x" })).result);
  expect(r.error).toMatch(/find_in_documents/);

  // AI settings has the section to turn it on
  await page.evaluate(() => { openAiSettings(); });
  await page.locator("#aiMeaning summary").click();
  await expect(page.locator("#aiEmbedModel")).toBeVisible();
  await expect(page.locator("#aiMeaningStatus")).toHaveText("Off.");
});
