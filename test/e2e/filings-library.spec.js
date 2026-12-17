// My filings library (#620): save a draft from one case, start a draft from it in another with the names swapped and
// marked, the export gate asks about the marks, and the agent tools find and start one.
const { test, expect, openApp } = require("./helpers");

const HTML = `<p>Avery Stone v. Harbor Storage LLC, Civil Action No. 2024-CV-0101</p><p>Harbor Storage LLC served evasive answers on March 4, 2024.</p>`;

async function oldCase(page) {
  await openApp(page);
  await page.evaluate(html => {
    startEmptyCase();
    Object.assign(caseData.caseInfo, { plaintiff: "Avery Stone", defendant: "Harbor Storage LLC", caseNumber: "2024-CV-0101" });
    createDraft("motion", "Motion to Compel Discovery", html);
    saveCaseState(); renderAll();
  }, HTML);
}

const toNewCase = page => page.evaluate(() => {
  Object.assign(caseData.caseInfo, { plaintiff: "Avery Stone", defendant: "Lakeview Rentals Inc.", caseNumber: "25-CV-9" });
  caseData.drafts = []; saveCaseState(); renderAll();
});

test("save a draft to the library, then start from it in another case", async ({ page }) => {
  await oldCase(page);
  await page.evaluate(() => setWorkspaceTab?.("drafts"));
  await page.locator("#draftsList [data-library-save]").first().evaluate(b => b.click());
  const save = page.locator("#saveToLibraryBox");
  await save.locator("#flTags").fill("compel, discovery");
  await save.locator("#flOutcome").selectOption("granted");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => page.evaluate(async () => (await loadFilingsLibrary()).length)).toBe(1);

  await toNewCase(page);
  await page.locator(".menu-item", { hasText: "My filings library" }).evaluate(b => b.click());
  const box = page.locator("#filingsLibraryBox");
  await box.locator("#flQuery").fill("compel");
  await expect(box.locator(".fl-item")).toHaveCount(1);
  await expect(box.locator(".fl-item")).toContainText("Avery Stone v. Harbor Storage LLC, No. 2024-CV-0101");
  await expect(box.locator(".fl-item")).toContainText("granted");
  if (process.env.SHOT) await page.locator(".app-dialog", { has: box }).screenshot({ path: process.env.SHOT });
  await box.getByRole("button", { name: "Start a draft from this" }).click();
  await expect(box.locator("#flStatus")).toContainText("Harbor Storage LLC → Lakeview Rentals Inc.");
  const html = await page.evaluate(() => caseData.drafts[0].html);
  expect(html).toContain('<mark class="fl-changed" title="Was: Harbor Storage LLC">Lakeview Rentals Inc.</mark>');
  expect(html).toContain('<mark class="fl-check" title="Check this for the new case">March 4, 2024</mark>');
  await page.getByRole("button", { name: "Close" }).click();

  // Printing asks about the marks first; removing them cleans the draft
  await page.evaluate(() => openDraft(caseData.drafts[0].id));
  await page.evaluate(() => { printActiveDraft(); });
  await expect(page.locator(".app-dialog", { hasText: "Check the marked spots first" })).toBeVisible();
  await page.evaluate(() => { window.exportPleadingToPDF = () => { window.__printed = true; }; });
  await page.getByRole("button", { name: "Remove the marks and continue" }).click();
  await expect.poll(() => page.evaluate(() => window.__printed === true)).toBe(true);
  expect(await page.evaluate(() => caseData.drafts[0].html.includes("<mark"))).toBe(false);
});

test("the agent tools search the library and start a draft from it", async ({ page }) => {
  await oldCase(page);
  await page.evaluate(async () => { await saveDraftToLibrary(caseData.drafts[0].id, { tags: "compel" }); });
  await toNewCase(page);
  const ctx = "({ claimEdit: () => null, fail: error => ({ result: { error } }) })";
  const found = await page.evaluate(async c => (await AgentTools.call("search_my_filings", { query: "motion to compel" }, eval(c))).result, ctx);
  expect(found.matches).toHaveLength(1);
  expect(found.matches[0].from).toContain("2024-CV-0101");
  const r = await page.evaluate(async ([c, id]) => (await AgentTools.call("start_draft_from_my_filing", { id }, eval(c))).result, [ctx, found.matches[0].id]);
  expect(r.swapped).toEqual(["Harbor Storage LLC → Lakeview Rentals Inc.", "2024-CV-0101 → 25-CV-9"]);
  expect(r.marksToCheck).toBe(1);
  expect(await page.evaluate(() => caseData.drafts.length)).toBe(1);
});
