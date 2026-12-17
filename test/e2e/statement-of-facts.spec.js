// Statement of Facts (#607): the Write menu makes a draft from the sourced facts in date order, each with its cite,
// and lists the facts left out for lack of a source.
const { test, expect, openApp } = require("./helpers");

test("Statement of Facts drafts the sourced facts in date order and lists the rest", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jordan Lee", defendant: "Acme Roofing, LLC" };
    caseData.timeline = [
      { date: "2025-03-09", event: "No one from Acme Roofing, LLC came out. #[Exhibit 1, Pg 2]" },
      { date: "2025-03-02", event: "Jordan Lee called Acme Roofing, LLC about the leak. #[Exhibit 1, Pg 1]" },
      { date: "2025-03-20", event: "Acme promised a refund.", requestSource: "Complaint, Pg 4" }
    ];
    normalizeCaseData(); saveCaseState(); renderAll();
    openStatementOfFacts();
  });
  const paper = page.locator("#pleadingPaper");
  await expect(paper.locator("h2")).toHaveText("STATEMENT OF FACTS");
  await expect(paper.locator("p").first()).toHaveText("On March 2, 2025, Plaintiff called Defendant about the leak (Exhibit 1, Pg 1). On March 9, 2025, no one from Defendant came out (Exhibit 1, Pg 2).");
  await expect(paper.locator(".sof-note")).toContainText("Acme promised a refund. (only alleged in a pleading)");
  await expect(page.locator("#pleadingTitle")).toHaveText("Statement of Facts");
  if (process.env.SHOT) await paper.screenshot({ path: process.env.SHOT });
});
