// Where a fact is used (#634): "Used in" on a fact, a corrected fact marks the draft, and updating takes the new sentence
const { test, expect, openApp } = require("./helpers");

test("a corrected fact marks the draft that repeats it, and the update takes the new sentence", async ({ page }) => {
  test.setTimeout(60_000);
  await openApp(page);
  await page.evaluate(() => {
    caseData.timeline = [{ servedBy: "PLAINTIFF", date: "Apr 20, 2026", event: "The house of sticks on Lot 2 cost $1,180 to build. #[Exhibit 4, Pg 1]" }];
    caseData.drafts = [];
    createDraft("statement-of-facts", "Statement of Facts", "<p>1. The house of sticks on Lot 2 cost $1,180 to build (Ex. 4 at 1).</p>");
    closeDraftEditor();
    renderAll();
  });
  await page.evaluate(() => setWorkspaceTab("chronology"));
  const badge = page.locator(".timeline-item .badge-used").first();
  await expect(badge).toHaveText("Used in 1");
  await badge.click();
  const dlg = page.locator(".app-dialog", { hasText: "Where this fact is used" });
  await expect(dlg).toContainText("Statement of Facts");
  await expect(dlg).toContainText("¶ 1");
  await dlg.getByRole("button", { name: "Close" }).click();

  await page.evaluate(() => { caseData.timeline[0].event = "The house of sticks on Lot 2 cost $1,280 to build. #[Exhibit 4, Pg 1]"; saveCaseState(); renderDrafts(); });
  const link = page.locator("#draftsList [data-fact-changes]");
  await expect(link).toHaveText("1 fact changed since");
  const tool = await page.evaluate(async () => (await AgentTools.get("fact_usage").run({})).result);
  expect(tool.draftsWithChangedFacts[0].draft).toBe("Statement of Facts");
  await page.evaluate(() => { document.querySelector("#draftsList [data-fact-changes]").click(); });
  const ch = page.locator(".app-dialog", { hasText: "Facts changed" });
  await expect(ch.locator(".fc-suggest")).toContainText("$1,280 to build (Ex. 4 at 1)");
  if (process.env.SHOT) await ch.screenshot({ path: process.env.SHOT });
  await ch.getByRole("button", { name: "Update the sentences" }).click();
  await expect(link).toHaveCount(0);
  expect(await page.evaluate(() => caseData.drafts[0].html)).toContain("$1,280 to build (Ex. 4 at 1)");
});
