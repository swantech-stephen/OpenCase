// Duplicate uploads (#124): the same file again asks first; copies are flagged on their cards
const { test, expect, openApp, fixture } = require("./helpers");

test("uploading a file already in the case asks, and copies are flagged", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1, null, { timeout: 20_000 });
  await page.waitForTimeout(400);

  // Skip: nothing added
  await page.setInputFiles("#fileInput", [fixture("notes.txt")]);
  const dialog = page.locator("dialog.app-dialog");
  await expect(dialog).toContainText("This file is already in the case");
  await expect(dialog).toContainText("the same file as Exhibit 1");
  await dialog.getByRole("button", { name: "Skip" }).click();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).length)).toBe(1);

  // Add anyway: both cards say they look like copies
  await page.setInputFiles("#fileInput", [fixture("notes.txt")]);
  await dialog.getByRole("button", { name: "Add anyway" }).click();
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await expect(page.locator('.exhibit-card[data-ref-index="0"] .duplicate-note')).toContainText("Possible duplicate: the same file as Exhibit 2");
  await expect(page.locator('.exhibit-card[data-ref-index="1"] .duplicate-note')).toContainText("Exhibit 1");
});
