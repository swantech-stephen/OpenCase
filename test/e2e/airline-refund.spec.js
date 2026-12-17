// Airline refunds and delays (#839): refund status, warnings, a draft, the card dispute link and the agent tool
const { test, expect, openApp } = require("./helpers");

test("airline refund: status, warnings, drafts and agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openAirlineRefund(); });
  const d = page.locator("dialog.app-dialog .airline-refund");
  await expect(d).toBeVisible();
  await d.locator('[data-fly="airline"]').fill("SkyCo");
  await d.locator('[data-fly="airline"]').dispatchEvent("change");
  await d.locator('[data-fly="what"]').selectOption("cancel");
  await d.locator('[data-fly="acceptedAlt"]').selectOption("no");
  await expect(d.locator(".fly-total")).toContainText("Refund of the fare likely owed");
  await expect(d.locator(".fly-warn")).toContainText("not just a voucher");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-fly-doc="refund"]').click();
  await expect(page.getByText('Drafted "Request to the airline for a refund or compensation"')).toBeVisible();
  const r = await page.evaluate(() => AgentTools.call("airline_refund", { set: { what: "denied", delayHours: 3, fare: 250 }, draft: "complaint" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.bumpPercent).toBe(400);
  expect(r.result.trip.fare).toBe(25000);
  expect(r.result.drafted).toBe("Complaint to the Department of Transportation");
});
