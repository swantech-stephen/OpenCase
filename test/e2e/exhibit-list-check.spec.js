// Exhibit list check (#621): each trial exhibit's disclosure and production, their exhibits never received, and a
// supplemental disclosure for the gaps.
const { test, expect, openApp } = require("./helpers");

async function setUp(page) {
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    caseData.caseInfo.plaintiff = "Avery Stone"; caseData.caseInfo.defendant = "Harbor Storage LLC";
    caseData.exhibits = [
      { id: "Exhibit 1", name: "lease.pdf", userDescription: "Signed lease", pages: [{ rawText: "Lease" }] },
      { id: "Exhibit 2", name: "photos.pdf", userDescription: "Photos of the unit", pages: [{ rawText: "Photos" }] },
      { id: "Exhibit 3", name: "ledger.pdf", userDescription: "Their rent ledger", pages: [{ rawText: "Ledger" }] }
    ];
    normalizeCaseData();
    const ex = CaseDocs.exhibits(caseData);
    const key = i => ProductionExport.keyOf(ex[i]);
    TrialExhibits.set(caseData, [key(0), key(1)]);
    ProductionHistory.record(caseData, { date: "2026-04-01", format: "pdf", entries: ProductionExport.plan(caseData).slice(0, 1) });
    caseData.theirProductions = [{ id: "p1", date: "2026-05-01", label: "First", keys: [key(2)] }];
    caseData.theirExhibits = [
      { id: "a", label: "D-1", description: "Rent ledger", key: key(2), objections: {} },
      { id: "b", label: "D-2", description: "Move-out checklist", key: key(1), objections: {} }
    ];
    saveCaseState(); renderAll();
  });
}

test("exhibit list check: produced, missing, theirs never received, and a supplement", async ({ page }) => {
  await openApp(page);
  await setUp(page);
  await page.locator(".menu-item", { hasText: "Exhibit list check" }).evaluate(b => b.click());
  const box = page.locator("#exhibitListCheckBox");
  await expect(box.locator(".elc-row")).toHaveCount(2);
  await expect(box.locator(".elc-row").nth(0)).toContainText("P-1 (Exhibit 1)");
  await expect(box.locator(".elc-row").nth(0)).toContainText("Production 1, 2026-04-01");
  await expect(box.locator(".elc-row").nth(0).locator(".elc-pill")).toHaveText("Produced");
  await expect(box.locator(".elc-row").nth(1).locator(".elc-pill")).toHaveText("Not disclosed or produced");
  await expect(box.locator('[data-elc-their="a"] .elc-pill')).toHaveText("Received");
  await expect(box.locator('[data-elc-their="b"] .elc-pill')).toHaveText("Never received");
  await expect(box.locator(".elc-summary")).toContainText("1 of yours need attention; 1 of theirs never received");
  if (process.env.SHOT) await page.locator(".app-dialog", { has: box }).screenshot({ path: process.env.SHOT });

  await page.getByRole("button", { name: "Draft a supplemental disclosure for the gaps" }).click();
  await expect.poll(() => page.evaluate(() => (caseData.drafts || []).map(d => d.title))).toContain("Supplemental Disclosure and Production");
  const html = await page.evaluate(() => caseData.drafts[0].html);
  expect(html).toContain("Plaintiff supplements");
  expect(html).toContain("Photos of the unit");
  expect(html).not.toContain("Signed lease");
});

test("the agent tool checks the list the same way", async ({ page }) => {
  await openApp(page);
  await setUp(page);
  const r = await page.evaluate(async () => (await AgentTools.call("check_exhibit_list", {}, {})).result);
  expect(r.checked).toBe("trial exhibit list");
  expect(r.ours.map(x => [x.exhibit, x.status])).toEqual([["P-1", "ok"], ["P-2", "missing"]]);
  expect(r.theirs.map(x => x.status)).toEqual(["received", "missing"]);
});
