// Benefit overpayment (#828): notice, dates, a budget, drafts; agent tool.
const { test, expect, openApp } = require("./helpers");

test("benefit overpayment from the menu and the agent", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openOverpayment(); });
  const d = page.locator("dialog.app-dialog .overpayment");
  const set = async (k, v) => { await d.locator(`[data-ovp="${k}"]`).fill(v); await d.locator(`[data-ovp="${k}"]`).dispatchEvent("change"); };
  await d.locator('[data-ovp="program"]').selectOption("SSA");
  await set("noticeOn", "2099-03-01");
  await set("amount", "4200");
  await set("reason", "work income");
  await expect(d.locator(".ovp-total").first()).toContainText("Ask to stop collection by 2099-04-05");
  await expect(d.locator(".ovp-total").first()).toContainText("appeal by 2099-05-05");
  const add = async (kind, label, amount) => {
    const row = d.locator(".ovp-add");
    await row.locator('[name="kind"]').selectOption(kind);
    await row.locator('[name="label"]').fill(label);
    await row.locator('[name="amount"]').fill(amount);
    await d.locator('[data-ovp-go="budget"]').click();
  };
  await add("income", "SSDI", "1400");
  await add("expense", "Rent", "1100");
  await add("expense", "Food", "400");
  await expect(d.locator(".ovp-total").last()).toContainText("short $100.00");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-ovp-doc="waiver"]').click();
  await expect(page.getByText('Drafted "Outline: overpayment waiver request"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const ok = await AgentTools.call("overpayment", { set: { withheldMonthly: 300, collection: "withholding" }, add_budget: [{ kind: "expense", label: "Phone", amount: 50 }], draft: "rate" }, ctx);
    const bad = await AgentTools.call("overpayment", { set: { program: "IRS" } }, ctx);
    return { drafted: ok.result.drafted, left: ok.result.budget.left, months: ok.result.budget.monthsToRepay, bad: JSON.stringify(bad) };
  });
  expect(r.drafted).toBe("Request for a lower repayment rate");
  expect(r.left).toBe(-15000);
  expect(r.months).toBe(14);
  expect(r.bad).toMatch(/Program/);
});
