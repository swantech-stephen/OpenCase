// Auto repair shop dispute (#912): estimate, charges with approvals, totals, a draft and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("auto repair: estimate, charges, totals, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openAutoRepair(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Auto repair shop dispute" });
  await dialog.getByLabel("Charged more than the estimate").check();
  await dialog.getByLabel("Shop", { exact: true }).fill("Quick Fix Auto");
  await dialog.getByLabel("Estimate ($)").fill("400");
  await dialog.getByLabel("The estimate was in writing").check();
  await dialog.getByLabel("Charge", { exact: true }).fill("Brake pads");
  await dialog.getByLabel("Amount", { exact: true }).fill("380");
  await dialog.getByLabel("Approval").selectOption("written");
  await dialog.getByRole("button", { name: "Add charge" }).click();
  await dialog.getByLabel("Charge", { exact: true }).fill("Rotors");
  await dialog.getByLabel("Amount", { exact: true }).fill("220");
  await dialog.getByRole("button", { name: "Add charge" }).click();
  await expect(dialog.locator(".arp-totals")).toContainText("Over the estimate $200.00");
  await expect(dialog.locator(".arp-totals")).toContainText("No approval recorded $220.00");
  await dialog.getByLabel("Paid by").selectOption("card");
  await dialog.getByLabel("Paid on").fill("2099-01-10");
  await expect(dialog.locator(".arp-dates")).toContainText("2099-03-11");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: dispute letter" }).click();
  await expect(page.getByText('Drafted "Dispute to the repair shop"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.call("auto_repair", { add_lines: [{ desc: "Shop fee", amount: 30 }], set: { carHeld: true }, draft: "parts" }, ctx);
    return { notApproved: r.result.totals.notApproved, drafted: r.result.drafted, held: r.result.record.carHeld, dl: DeadlineRules.list(caseData, { now: "2099-01-11" }).some(x => x.id === "arp-card") };
  });
  expect(out).toEqual({ notApproved: 25000, drafted: "Request for invoice, authorization records and old parts", held: true, dl: true });
});
