// Towed car (#838): fees and storage total, warnings, a draft, and the agent tool
const { test, expect, openApp } = require("./helpers");

test("towed car: storage total, warnings, drafts and agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openTowedCar(); });
  const d = page.locator("dialog.app-dialog .towed-car");
  await expect(d).toBeVisible();
  for (const [k, v] of [["company", "Ace Towing"], ["towFee", "200"], ["releaseFee", "50"]]) {
    await d.locator(`[data-tow="${k}"]`).fill(v);
    await d.locator(`[data-tow="${k}"]`).dispatchEvent("change");
  }
  await d.locator('[data-tow="orderedBy"]').selectOption("property");
  await d.locator('[data-tow="signs"]').selectOption("no");
  await expect(d.locator(".tow-total")).toContainText("$250.00");
  await expect(d.locator(".tow-warn")).toContainText("No signs were posted");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-tow-doc="dispute"]').click();
  await expect(page.getByText('Drafted "Dispute of tow and storage charges"')).toBeVisible();
  const r = await page.evaluate(() => AgentTools.call("towed_car", { set: { storagePerDay: 25, state: "CA" }, draft: "complaint" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.tow.storagePerDay).toBe(2500);
  expect(r.result.drafted).toBe("Complaint about a tow company");
});
