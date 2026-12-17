// Card billing dispute (#806): a charge, the 60-day notice date, a merchant contact, letters and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("billing dispute: notice date, contacts, letters, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openBillingDispute(); });
  const d = page.locator("dialog.app-dialog .billing-dispute");
  await d.locator('[data-bd-new="merchant"]').fill("Sofa Barn");
  await d.locator('[data-bd-new="amount"]').fill("900");
  await d.locator("[data-bd-add]").click();
  await d.locator('[data-bd="statementOn"]').fill("2099-03-05");
  await expect(d.locator(".bd-status")).toContainText("2099-05-04");
  await expect(d.locator(".bd-warn")).toContainText("try the merchant first");
  await d.locator('[data-bd-c="on"]').fill("2099-03-10");
  await d.locator('[data-bd-c="result"]').fill("No answer");
  await d.locator("[data-bd-contact]").click();
  await expect(d.locator(".bd-list")).toContainText("No answer");
  await d.locator('[data-bd="account"]').selectOption("debit");
  await d.locator('[data-bd="reason"]').selectOption("unauthorized");
  await expect(d.locator('[data-bd="lostOn"]')).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-bd-letter="notice"]').click();
  await expect(page.getByText('Drafted "Billing error notice: Sofa Barn"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) };
    const ok = await AgentTools.call("billing_dispute", { charge: { merchant: "Gadget Co", amount: 50, statementOn: "2099-03-05", noticeSentOn: "2099-03-10" } }, ctx);
    const bad = await AgentTools.call("billing_dispute", { id: "C9", letter: "notice" }, ctx);
    return { n: ok.result.charges.length, resolveBy: ok.result.charges[1].status.resolveBy, bad: JSON.stringify(bad) };
  });
  expect(r.n).toBe(2);
  expect(r.resolveBy).toBe("2099-06-08");
  expect(r.bad).toMatch(/No charge C9/);
});
