// Court fines and fees (#830): a case, a payment, a field change, drafts; finances from Fee waiver; agent tool.
const { test, expect, openApp } = require("./helpers");

test("court fines and fees from the menu and the agent", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.feeWaiver = { household: 2, income: { wages: 1200 }, expenses: { housing: 900, food: 400 }, benefits: ["snap"] }; openCourtDebt(); });
  const d = page.locator("dialog.app-dialog .court-debt");
  const add = d.locator('[data-cdb-add="case"]');
  await add.locator('[name="court"]').fill("Fulton Traffic Court");
  await add.locator('[name="caseNumber"]').fill("T-123");
  await add.locator('[name="kind"]').selectOption("traffic");
  await add.locator('[name="owed"]').fill("850");
  await add.locator('[name="dueOn"]').fill("2099-01-10");
  await d.locator('[data-cdb-go="case"]').click();
  await expect(d.locator(".cdb-item").first()).toContainText("left $850.00");
  await d.locator('[data-cdb-f="consequence"]').selectOption("license");
  await expect(d.locator(".cdb-warn")).toContainText("license is suspended");
  const pay = d.locator('[data-cdb-add="payment"]');
  await pay.locator('[name="on"]').fill("2099-01-02");
  await pay.locator('[name="amount"]').fill("50");
  await d.locator('[data-cdb-go="payment"]').click();
  await expect(d.locator(".cdb-total")).toContainText("left $800.00");
  await expect(d).toContainText("Household of 2");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator("[data-cdb-ask]").selectOption("service");
  await d.locator('[data-cdb-doc="request"]').click();
  await expect(page.getByText('Drafted "Request for community service"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const ok = await AgentTools.call("court_debt", { add_case: { court: "City Court", caseNumber: "M-9", owed: 200, consequence: "warrant" }, add_payment: { on: "2099-01-03", amount: 25 }, draft: "statement" }, ctx);
    const bad = await AgentTools.call("court_debt", { update_case: { id: "C1", result: "maybe" } }, ctx);
    return { drafted: ok.result.drafted, left: ok.result.balances.left, warn: ok.result.warnings.join(" "), bad: JSON.stringify(bad) };
  });
  expect(r.drafted).toBe("Ability-to-pay statement");
  expect(r.left).toBe(97500);
  expect(r.warn).toContain("M-9: there's a warrant");
  expect(r.bad).toMatch(/Result/);
});
