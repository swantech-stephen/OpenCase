// Rental car damage claim (#922): the return, charges, a draft and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("rental car: return, charges, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openRentalCar(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Rental car damage claim" });
  await dialog.getByLabel("Rental company").fill("ZipRent");
  await dialog.getByLabel("Agreement number").fill("RA-1001");
  await dialog.getByLabel("How I returned it").selectOption("afterhours");
  await expect(dialog.locator(".rnt-warn")).toContainText("No one checked the car");
  await dialog.getByLabel("Kind of charge").selectOption("repair");
  await dialog.getByLabel("Charge amount").fill("800");
  await dialog.getByRole("button", { name: "Add charge" }).click();
  await dialog.getByLabel("Kind of charge").selectOption("lossofuse");
  await dialog.getByLabel("Charge details").fill("6 days");
  await dialog.getByLabel("Charge amount").fill("350");
  await dialog.getByRole("button", { name: "Add charge" }).click();
  await expect(dialog.locator(".rnt-totals")).toContainText("Disputed $1,150.00");
  await expect(dialog.locator(".rnt-warn")).toContainText("fleet utilization logs");
  await expect(dialog.getByLabel("Agreement number")).toHaveValue("RA-1001");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: dispute and ask for their records" }).click();
  await expect(page.getByText('Drafted "Dispute of rental car damage charges"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.call("rental_car", { set: { cardBenefit: true, returnedOn: "2099-01-10" }, add_charges: [{ kind: "admin", amount: 75, agree: true }], draft: "benefit" }, ctx);
    return { billed: r.result.totals.billed, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-01-11" }).some(x => x.id === "rnt-benefit") };
  });
  expect(out).toEqual({ billed: 122500, drafted: "Notice of claim to the card's rental car benefit", dl: true });
});
