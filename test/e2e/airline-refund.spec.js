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

test("airline refund: an itemized claim for a delayed bag (#945)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); AirlineRefund.set(caseData, { airline: "SkyCo", flight: "SK 12", what: "bag-delayed", international: "yes", delayHours: 30 }); openAirlineRefund(); });
  const d = page.locator("dialog.app-dialog .airline-refund");
  await d.getByLabel("File reference (from the bag report)").fill("ATLSK12345");
  await d.getByLabel("File reference (from the bag report)").dispatchEvent("change");
  await d.getByLabel("Checked bag fee paid").fill("35");
  await d.getByLabel("Checked bag fee paid").dispatchEvent("change");
  await d.getByLabel("Item", { exact: true }).fill("Toiletries");
  await d.getByLabel("Item value").fill("42.50");
  await d.getByLabel("Receipt").check();
  await d.getByRole("button", { name: "Add item" }).click();
  await d.getByLabel("Item", { exact: true }).fill("Interview suit");
  await d.getByLabel("Item value").fill("300");
  await d.getByRole("button", { name: "Add item" }).click();
  await expect(d.locator(".fly-items tbody tr")).toHaveCount(2);
  await expect(d.locator(".fly-bag-total")).toContainText("$377.50");
  await expect(d.locator(".fly-warn")).toContainText("1,519 Special Drawing Rights");
  await d.locator(".fly-bag").scrollIntoViewIfNeeded();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.getByRole("button", { name: "Remove Interview suit" }).click();
  await expect(d.locator(".fly-bag-total")).toContainText("$77.50");
  const r = await page.evaluate(async () => {
    const out = await AgentTools.call("airline_refund", { add_bag_items: [{ label: "Phone charger", value: 25, kind: "interim", receipt: true }], draft: "bag" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { total: out.result.bag.total, drafted: out.result.drafted };
  });
  expect(r).toEqual({ total: 10250, drafted: "Checked bag claim" });
});
