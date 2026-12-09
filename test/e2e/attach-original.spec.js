// Attaching the original to an exhibit uploaded before originals were kept (#116)
const fs = require("fs");
const { test, expect, openApp, fixture } = require("./helpers");

test("attach an original to an older exhibit, one at a time or matched in bulk", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(500);
  // As if uploaded before originals were kept
  await page.evaluate(() => { CaseDocs.exhibits(caseData).forEach(ex => ex.pages.forEach(p => delete p.original)); renderAll(); });

  // One at a time, from the exhibit's toolbar
  const card = page.locator('.exhibit-card[data-ref-index="0"]');
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), card.getByRole("button", { name: "Attach original" }).click()]);
  await chooser.setFiles(fixture("medical.pdf"));
  await expect(page.locator("body")).toContainText("Attached medical.pdf to Exhibit 1");
  await expect(card.getByRole("button", { name: "Attach original" })).toHaveCount(0);
  const stored = await page.evaluate(() => originalsOf(CaseDocs.exhibits(caseData)[0]).map(o => o.name));
  expect(stored).toEqual(["medical.pdf"]);

  // In bulk, from the production dialog: notes.txt matches Exhibit 2 by its SHA-256
  await page.evaluate(() => { exportEvidenceZip(); });
  const dialog = page.locator("dialog.app-dialog").first();
  await expect(dialog.locator("button.production-no-original")).toHaveCount(1);
  const [bulk] = await Promise.all([page.waitForEvent("filechooser"), dialog.locator("[data-attach-all]").click()]);
  await bulk.setFiles([fixture("notes.txt")]);
  const confirm = page.locator("dialog.app-dialog", { hasText: "Attach originals" });
  await expect(confirm).toContainText("→ Exhibit 2 (same SHA-256)");
  await confirm.getByRole("button", { name: "Attach", exact: true }).click();
  await expect(dialog.locator(".production-attached")).toHaveCount(1);
  const both = await page.evaluate(() => CaseDocs.exhibits(caseData).map(ex => originalsOf(ex).length));
  expect(both).toEqual([1, 1]);
  expect(fs.existsSync(fixture("notes.txt"))).toBe(true);
});
