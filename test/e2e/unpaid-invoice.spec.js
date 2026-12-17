// Unpaid invoices (#893): invoices, a payment, the balance, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("unpaid invoices: invoices, payment, balance, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openUnpaidInvoice(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Unpaid invoices" });
  const set = async (k, v) => { const i = dialog.locator(`[data-upi="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await set("client", "Acme LLC");
  await dialog.locator('[data-upi="state"]').selectOption("GA");
  await dialog.locator('[data-upi="agreement"]').selectOption("written");
  await dialog.getByLabel("Invoice number").fill("101");
  await dialog.getByLabel("Invoice date").fill("2020-01-01");
  await dialog.getByLabel("Invoice amount").fill("1500");
  await dialog.getByRole("button", { name: "Add invoice" }).click();
  await dialog.getByLabel("Payment amount").fill("500");
  await dialog.getByRole("button", { name: "Add payment" }).click();
  await expect(dialog.locator(".upi-due", { hasText: "Owed: $1,000.00" })).toBeVisible();
  await expect(dialog.locator(".upi-late")).toContainText("days late");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: final demand" }).click();
  await expect(page.getByText('Drafted "Final demand for payment"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("unpaid_invoice", { add_invoices: [{ number: "102", date: "2099-01-01", amount: 250 }], set: { demandSentOn: "2099-02-01", demandDays: 14 }, draft: "worksheet" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { drafted: r.result.drafted, balance: r.result.account.balance, dl: DeadlineRules.list(caseData, { now: "2099-02-02" }).some(d => d.id === "upi-demand") };
  });
  expect(out).toEqual({ drafted: "Small claims worksheet: unpaid invoices", balance: 125000, dl: true });
});
