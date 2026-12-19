// Grain and livestock sales (#1099): contract, loads, settlement, owed, letters, storage, agent tool.
const { test, expect, openApp } = require("./helpers");

test("farm marketing: contract, loads, settlement, letters, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openFarmMarketing(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Grain and livestock sales" });
  await dialog.getByLabel("Buyer", { exact: true }).fill("Valley Grain");
  await dialog.getByLabel("Commodity", { exact: true }).fill("Corn");
  await dialog.getByLabel("Contract quantity").fill("10000");
  await dialog.getByRole("button", { name: "Add contract" }).click();
  await dialog.getByLabel("Price per unit ($)").fill("4.50");
  await dialog.getByLabel("Price per unit ($)").blur();
  await dialog.getByLabel("Delivered on").fill("2000-10-05");
  await dialog.getByLabel("Quantity delivered").fill("2000");
  await dialog.getByLabel("Scale ticket").fill("T-88");
  await dialog.getByLabel("Moisture").fill("17%");
  await dialog.getByRole("button", { name: "Add load" }).click();
  await expect(dialog.locator(".mk-summary")).toContainText("Delivered 2,000 of 10,000 bushels · 8,000 left · worth $9,000.00 · paid $0.00");
  await dialog.getByLabel("Settlement date").fill("2000-10-06");
  await dialog.getByLabel("Settlement gross").fill("4500");
  await dialog.getByLabel("Settlement discounts").fill("300");
  await dialog.getByRole("button", { name: "Add settlement" }).click();
  await expect(dialog.locator(".mk-warn")).toContainText("but settlements total $4,500.00");
  await expect(dialog.locator(".mk-warn")).toContainText("(7% of gross)");
  await dialog.getByRole("button", { name: "Mark paid" }).click();
  await expect(dialog.locator(".mk-summary")).toContainText("paid $4,200.00");
  await dialog.getByLabel("Stored where").fill("Bin 3");
  await dialog.getByLabel("Stored quantity").fill("5000");
  await dialog.getByRole("button", { name: "Add storage" }).click();
  await expect(dialog.locator(".mk-list").last()).toContainText("Bin 3 · 5,000 bushels");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Dispute grade" }).click();
  await expect(page.getByText('Drafted "Grading dispute: Valley Grain 2000-10-05"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await dialog.getByRole("button", { name: "Draft: ask for payment" }).click();
  await expect(page.getByText('Drafted "Payment due: Valley Grain Corn"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("farm_marketing");
    const r = await T.run({ add_contract: { buyer: "Sale barn", commodity: "Feeder calves", quantity: 40, unit: "head", deliverTo: "2099-10-01" }, add_delivery: { quantity: 12, on: "2099-09-01" } }, ctx);
    return { added: r.result.added, left: r.result.analysis.MC2.remaining, bad: (await T.run({ add_contract: { buyer: "X", commodity: "Y", unit: "barrels" } }, ctx)).error, ids: DeadlineRules.list(caseData).filter(e => e.kind === "farm-marketing").map(e => e.id) };
  });
  expect(out.added).toBe("MC2");
  expect(out.left).toBe(28);
  expect(out.bad).toMatch(/^unit is one of/);
  expect(out.ids).toEqual(["mk-deliver-MC2"]);
});
