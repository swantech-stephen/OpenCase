// Keep or shred (#1122): set a keep period, see what's older, log it cleared, a hold stops it, agent tool.
const { test, expect, openApp } = require("./helpers");

test("keep or shred: periods, ready count, log, hold, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    MatterType.set(caseData, "farm");
    Payments.add(caseData, [{ date: "2012-03-01", description: "Feed store", amount: 12000, kind: "payment" }, { date: "2014-05-05", description: "Hog sale", amount: 500000, kind: "deposit" }, { date: "2025-03-05", description: "Fuel", amount: 9000, kind: "payment" }]);
    saveCaseState(); renderAll(); openKeepOrShred();
  });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Keep or shred" });
  const money = dialog.locator("tr", { hasText: "Money lines" });
  await expect(money).toContainText("Kept");
  await dialog.getByLabel("Years to keep Money lines (statements and receipts)").fill("7");
  await dialog.getByLabel("Years to keep Money lines (statements and receipts)").press("Tab");
  await expect(money).toContainText(/2 before \d{4}-\d{2}-\d{2}/);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Log Money lines (statements and receipts) as cleared" }).click();
  await page.locator("dialog.app-dialog", { hasText: "How did you clear them?" }).getByRole("button", { name: "Shredded" }).click();
  await expect(dialog.locator(".ks-log")).toContainText("shredded");
  await expect(money).toContainText("None due");

  // A hold stops anything being listed as ready
  await dialog.getByLabel("Hold: a lawsuit, claim or dispute is open or expected").check();
  await expect(dialog.locator(".ks-hold")).toContainText("Nothing is listed as ready to clear");
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("keep_or_shred");
    const held = await T.run({ log_cleared: { kind: "money", through: "2020-01-01", how: "shredded" } }, ctx);
    const off = await T.run({ hold: false, set_years: { mileage: 3 } }, ctx);
    return { held: held.error, years: caseData.keepPlan.years, step: off.step };
  });
  expect(out.held).toContain("hold");
  expect(out.years).toEqual({ money: 7, mileage: 3 });
  expect(out.step).toContain("hold off");
  await dialog.getByRole("button", { name: "Log to draft" }).click();
  await expect(page.getByText('Drafted "Records keeping and disposal log"')).toBeVisible();
});

test("keep or shred: a lawsuit holds everything", async ({ page }) => {
  await openApp(page);
  const s = await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    Payments.add(caseData, [{ date: "2012-03-01", description: "Feed store", amount: 12000, kind: "payment" }]);
    KeepOrShred.setYears(caseData, "money", 7);
    return KeepOrShred.status(caseData);
  });
  expect(s.ready).toEqual([]);
  expect(s.hold.join(" ")).toContain("lawsuit");
});
