// Damages (#127): amounts found in the exhibits are kept or dropped, totalled with interest, and the total goes into
// the prayer for relief and the binder
const { test, expect, openApp } = require("./helpers");

test("find amounts in the exhibits, keep the damages, and use the total in the prayer for relief", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    CaseDocs.add(caseData, { name: "invoice.pdf", description: "Roof invoice", pages: [{ rawText: "Acme Roofing invoice 77\nLabor $400.00\nTotal due: $1,245.10" }] }, "exhibit");
    reindexExhibits();
    caseData.relief = ["Court costs"];
    renderAll();
  });

  await page.locator("#reliefSummaryView").getByRole("button", { name: /^Damages/ }).click();
  const dialog = page.locator("dialog.app-dialog", { hasText: "Damages" });
  await dialog.getByRole("button", { name: "Find amounts in exhibits" }).click();
  await expect(dialog.locator("tr.is-proposed")).toHaveCount(2);
  // Keep the total, drop the labor line (it's part of the total)
  await dialog.locator("tr.is-proposed").first().getByRole("button", { name: "Keep" }).click();
  await dialog.locator("tr.is-proposed").first().getByRole("button", { name: "Remove" }).click();
  await expect(dialog.locator("tr.is-proposed")).toHaveCount(0);
  await expect(dialog.locator("[data-total]")).toHaveText("$1,245.10");

  // Another line by hand
  await dialog.getByRole("button", { name: "Add a line" }).click();
  const last = dialog.locator(".damages-table tbody tr").last();
  await last.locator('[data-field="category"]').selectOption("Medical expenses");
  await last.locator('[data-field="description"]').fill("ER visit");
  await last.locator('[data-field="amount"]').fill("$845.10");
  await last.locator('[data-field="amount"]').press("Tab");
  await expect(dialog.locator("[data-total]")).toHaveText("$2,090.20");
  await dialog.locator('[data-interest="rate"]').fill("7");
  await dialog.locator('[data-interest="rate"]').press("Tab");
  await dialog.locator('[data-interest="from"]').fill("2026-01-01");
  await dialog.locator('[data-interest="from"]').press("Tab");
  await expect(dialog.locator(".damages-totals")).toContainText("With interest");

  await dialog.getByRole("button", { name: "Use total in prayer for relief" }).click();
  expect(await page.evaluate(() => caseData.relief)).toEqual([
    "Special damages in the amount of $2,090.20, as itemized in the damages schedule, together with prejudgment interest",
    "Court costs"
  ]);
  await expect(page.locator("#reliefSummaryView").getByRole("button", { name: "Damages: $2,090.20" })).toBeVisible();
  const lines = await page.evaluate(() => caseData.damages.lines.map(l => [l.category, l.amount, l.cite, Boolean(l.proposed)]));
  expect(lines).toEqual([["Other", 124510, "Exhibit 1, Pg 1", false], ["Medical expenses", 84510, "", false]]);

  // The binder carries the schedule
  await page.evaluate(() => exportPrintableBinder());
  const binder = page.frameLocator("#binderFrame");
  await expect(binder.locator("[data-damages-schedule]")).toContainText("Subtotal: Medical expenses");
  await expect(binder.locator("[data-damages-schedule]")).toContainText("Exhibit 1, Pg 1");
});
