// Bank froze or closed my account (#924): the account, the regulator, a bounced payment, a draft and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("bank freeze: regulator, bounced payment, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openBankFreeze(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Bank froze or closed my account" });
  await dialog.getByLabel("Bank or credit union").fill("First National");
  await dialog.getByLabel("Charter").selectOption("national");
  await expect(dialog.locator(".bfz-reg")).toContainText("Comptroller of the Currency");
  await dialog.getByLabel("What they did").selectOption("closed");
  await dialog.getByLabel("Money held ($)").fill("2300");
  await dialog.getByLabel(/federal benefits are deposited here/).check();
  await expect(dialog.locator(".bfz-warn")).toContainText("31 C.F.R. Part 212");
  await dialog.getByLabel("Bounced on").fill("2099-01-03");
  await dialog.getByLabel("Payment to").fill("Landlord");
  await dialog.getByLabel("Payment amount").fill("900");
  await dialog.getByLabel("Fee charged").fill("35");
  await dialog.getByRole("button", { name: "Add bounced payment" }).click();
  await expect(dialog.locator(".bfz-total")).toContainText("$35.00");
  await expect(dialog.getByLabel("Bank or credit union")).toHaveValue("First National");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: ask for my money" }).click();
  await expect(page.getByText('Drafted "Demand to release my account funds"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.call("bank_freeze", { set: { kind: "creditunion", charter: "federal", releaseAskedOn: "2099-02-01" }, add_bounced: [{ date: "2099-01-04", payee: "Car", fee: 30 }], draft: "complaint" }, ctx);
    return { fees: r.result.totals.fees, reg: r.result.regulators[0].key, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-02-02" }).some(x => x.id === "bfz-follow") };
  });
  expect(out).toEqual({ fees: 6500, reg: "ncua", drafted: "Complaint summary: account frozen or closed", dl: true });
});
