// Exhibit concordance (#596): copies share a row, a name from a filing is recorded, and the lookup finds it.
const { test, expect, openApp } = require("./helpers");

test("one document in three roles is one row, and their Exhibit B finds it", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const sha = "b".repeat(64);
    const text = "The roof inspection report dated March 3 found missing shingles on the north slope and water damage in the attic.";
    caseData.documents = [
      { id: "Exhibit 1", uid: "c1", tags: ["evidence"], userDescription: "Roof inspection report", pages: [{ rawText: text, original: { id: "o1", sha256: sha } }] },
      { id: "Exhibit 2", uid: "c2", tags: ["evidence"], userDescription: "Their copy of the report", pages: [{ rawText: `DEF000044 ${text}`, original: { id: "o2", sha256: sha } }] },
      { id: "Exhibit 3", uid: "c3", tags: ["evidence"], userDescription: "Photo of the attic", pages: [{ rawText: "attic photo" }] }
    ];
    caseData.trialExhibits = ["c1"];
    caseData.theirProductions = [{ id: "p1", date: "2026-02-01", label: "First production", keys: ["c2"] }];
    renderAll();
    openConcordance();
  });
  const dialog = page.locator(".concordance");
  await expect(dialog.locator(".concordance-row")).toHaveCount(2);
  const report = dialog.locator(".concordance-row").first();
  await expect(report.locator(".concordance-head")).toContainText("Exhibit 1 / Exhibit 2");
  await expect(report.locator(".concordance-chip.trial")).toHaveText("P-1");
  await expect(report.locator(".concordance-chip.theirs")).toHaveText("DEF000044");
  await report.locator("[data-role]").selectOption("theirs");
  await report.locator("[data-label]").fill("Exhibit B");
  await report.locator("[data-where]").fill("Def. Motion for Summary Judgment");
  await report.locator("[data-add]").click();
  await expect(report.locator(".concordance-aliases")).toContainText("Their exhibit: Exhibit B (Def. Motion for Summary Judgment)");
  await page.fill("#concordanceFind", "defendant's Exhibit B");
  await expect(dialog.locator(".concordance-hit").first()).toContainText("Exhibit 1 / Exhibit 2");
  await page.fill("#concordanceFind", "DEF000044");
  await expect(dialog.locator(".concordance-hit").first()).toContainText("P-1");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  expect(await page.evaluate(() => caseData.documents[0].aliases)).toEqual([{ role: "theirs", label: "Exhibit B", where: "Def. Motion for Summary Judgment" }]);
});
