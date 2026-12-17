// Utility shutoff (#831): fill the notice, see the days left, draft the plan request, and the agent tool
const { test, expect, openApp } = require("./helpers");

test("utility shutoff: days left, warnings, drafts and agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openUtilityShutoff(); });
  const d = page.locator("dialog.app-dialog .utility-shutoff");
  await expect(d).toBeVisible();
  await d.locator('[data-ush="utility"]').fill("Peach Electric");
  await d.locator('[data-ush="utility"]').dispatchEvent("change");
  await d.locator('[data-ush="pastDue"]').fill("300");
  await d.locator('[data-ush="pastDue"]').dispatchEvent("change");
  await d.locator('[data-ush="medical"]').selectOption("yes");
  await expect(d.locator(".ush-total")).toContainText("$300.00");
  await expect(d.locator(".ush-warn")).toContainText(/medical/i);
  await d.locator('[data-ush-doc="plan"]').click();
  await expect(page.getByText('Drafted "Request for a utility payment plan"')).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  const r = await page.evaluate(() => AgentTools.call("utility_shutoff", { set: { state: "TX", pastDue: 125 }, draft: "complaint" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.shutoff.pastDue).toBe(12500);
  expect(r.result.drafted).toBe("Complaint to the utility commission");
});
