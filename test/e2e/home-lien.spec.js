// Lien on my home (#923): the state's dates, a payment with a waiver, a draft and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("home lien: dates, payments, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openHomeLien(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Lien on my home" });
  await dialog.getByLabel("Who filed it").fill("ABC Supply");
  await dialog.getByLabel("They are").selectOption("supplier");
  await dialog.getByLabel("Property address").fill("1 Elm St");
  await dialog.getByLabel("State (two letters)").fill("GA");
  await dialog.getByLabel("Last day of work or materials").fill("2099-01-01");
  await dialog.getByLabel("Lien recorded").fill("2099-04-15");
  await expect(dialog.locator(".hln-dates")).toContainText("2099-04-01");
  await expect(dialog.locator(".hln-dates")).toContainText("2100-04-15");
  await expect(dialog.locator(".hln-warn")).toContainText("after the last day to record");
  await dialog.getByLabel("Payment date").fill("2099-01-05");
  await dialog.getByLabel("Paid to").fill("BuildCo");
  await dialog.getByLabel("Payment amount").fill("10000");
  await dialog.getByLabel("Lien waiver").selectOption("unconditional");
  await dialog.getByRole("button", { name: "Add payment" }).click();
  await expect(dialog.locator(".hln-total")).toContainText("$10,000.00");
  await expect(dialog.getByLabel("Who filed it")).toHaveValue("ABC Supply");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: demand to release the lien" }).click();
  await expect(page.getByText('Drafted "Demand to release the lien on my home"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.call("home_lien", { set: { amount: 4200 }, add_payments: [{ date: "2099-02-01", to: "BuildCo", amount: 500 }], draft: "waivers" }, ctx);
    return { paid: r.result.payments.paid, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-05-01" }).some(x => x.id === "hln-enforce") };
  });
  expect(out).toEqual({ paid: 1050000, drafted: "Request for lien waivers from my contractor", dl: true });
});
