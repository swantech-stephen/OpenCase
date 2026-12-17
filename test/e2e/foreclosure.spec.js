// Mortgage foreclosure (#852): dates from the sale and application, a letter, drafts and the agent tool
const { test, expect, openApp } = require("./helpers");

test("foreclosure: dates, letters, drafts and agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openForeclosure(); });
  const d = page.locator("dialog.app-dialog .foreclosure");
  await expect(d).toBeVisible();
  const set = async (k, v) => { await d.locator(`[data-fcl="${k}"]`).fill(v); await d.locator(`[data-fcl="${k}"]`).dispatchEvent("change"); };
  await set("servicer", "Acme Servicing");
  await set("saleOn", "2099-06-01");
  await expect(d.locator(".fcl-dates")).toContainText("2099-04-24");
  await set("applicationCompleteOn", "2099-01-04");
  await expect(d.locator(".fcl-dates")).toContainText("2099-02-03");
  await expect(d.locator(".fcl-dates")).toContainText("on hold");
  await d.locator('.fcl-add [data-new="about"]').fill("Payment not credited");
  await d.locator("[data-fcl-add]").click();
  await expect(d.locator(".fcl-list")).toContainText("Payment not credited");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-fcl-doc="application"]').click();
  await expect(page.getByText('Drafted "Loss mitigation application cover letter"')).toBeVisible();
  const r = await page.evaluate(() => AgentTools.call("foreclosure", { set: { amountBehind: 7252.5, decision: "denied", decisionOn: "2099-01-20" }, draft: "appeal" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.record.amountBehind).toBe(725250);
  expect(r.result.dates.appealBy).toBe("2099-02-03");
  expect(r.result.drafted).toBe("Appeal of loan modification denial");
});
