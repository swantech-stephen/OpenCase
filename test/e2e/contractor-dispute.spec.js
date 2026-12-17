// Contractor dispute (#798): enter the job, a payment and a defect, see the claim, send it to Damages and draft the demand.
const { test, expect, openApp } = require("./helpers");

test("contractor dispute: claim, damages, demand, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openContractorDispute(); });
  const d = page.locator("dialog.app-dialog .contractor-dispute");
  await d.locator('[data-cd="contractor"]').fill("Acme Roofing");
  await d.locator('[data-cd="contractor"]').press("Tab");
  await d.locator('[data-cd="scope"]').fill("replace the roof");
  await d.locator('[data-cd="scope"]').press("Tab");
  await d.locator('[data-cd="price"]').fill("12000");
  await d.locator('[data-cd="price"]').press("Tab");
  await d.locator('[data-cd="percentDone"]').fill("40");
  await d.locator('[data-cd="percentDone"]').press("Tab");
  await d.locator('[data-cd-pay="on"]').fill("2026-03-08");
  await d.locator('[data-cd-pay="amount"]').fill("9000");
  await d.locator('[data-cd-add="payment"]').click();
  await d.locator('[data-cd-def="what"]').fill("Leak at the flashing");
  await d.locator('[data-cd-def="estimate"]').fill("1200");
  await d.locator('[data-cd-add="defect"]').click();
  await expect(d.locator(".cd-total")).toContainText("claim $5,400.00");
  await expect(d.locator(".cd-warn")).toContainText("licensing board");
  if (process.env.SHOT) await d.screenshot({ path: process.env.SHOT });
  await d.locator("[data-cd-damages]").click();
  expect(await page.evaluate(() => Damages.state(caseData).lines.map(l => [l.category, l.amount]))).toEqual([["Repair and replacement", 540000]]);
  await d.locator("[data-cd-draft]").click();
  await expect(page.getByText('Drafted "Demand to Acme Roofing"')).toBeVisible();
  const out = await page.evaluate(async () => AgentTools.call("contractor_dispute", { payment: { on: "2026-03-20", amount: 500, method: "cash" }, damages: true },
    { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) }));
  expect(out.result.totals.paid).toBe(950000);
  expect(await page.evaluate(() => Damages.state(caseData).lines.length)).toBe(1);
});
