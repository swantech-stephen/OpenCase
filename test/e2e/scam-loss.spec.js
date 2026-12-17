// Scam or fraud loss (#845): add a payment, the per-method step, the dispute window, a draft and the agent tool
const { test, expect, openApp } = require("./helpers");

test("scam loss: payments, windows, drafts and agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openScamLoss(); });
  const d = page.locator("dialog.app-dialog .scam-loss");
  await expect(d).toBeVisible();
  await d.locator('[data-new="date"]').fill("2026-12-15");
  await d.locator('[data-new="amount"]').fill("1200");
  await d.locator('[data-new="method"]').selectOption("wire");
  await d.locator('[data-new="to"]').fill("First Bank");
  await d.locator("[data-scm-add]").click();
  await expect(d.locator(".scm-pays")).toContainText("First Bank");
  await expect(d.locator(".scm-total")).toContainText("$1,200.00");
  await expect(d.locator(".scm-warn")).toContainText("recall request");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-scm-doc="wire"]').click();
  await expect(page.getByText('Drafted "Wire recall request"')).toBeVisible();
  const r = await page.evaluate(() => AgentTools.call("scam_loss", { set: { discoveredOn: "2026-12-16" }, add_payments: [{ date: "2026-12-15", amount: 300, method: "debit", unauthorized: "yes", statementOn: "2026-12-16" }], draft: "dispute" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.totals.lost).toBe(150000);
  expect(r.result.windows.find(w => w.method === "debit").fastBy).toBe("2026-12-18");
  expect(r.result.drafted).toBe("Dispute of fraudulent transactions");
});
