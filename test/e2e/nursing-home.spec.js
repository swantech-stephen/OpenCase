// Nursing home or assisted living (#846): an incident, records and discharge dates, drafts and the agent tool
const { test, expect, openApp } = require("./helpers");

test("nursing home: incidents, dates, drafts and agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openNursingHome(); });
  const d = page.locator("dialog.app-dialog .nursing-home");
  await expect(d).toBeVisible();
  await d.locator('[data-nh="resident"]').fill("Ruth Doe");
  await d.locator('[data-nh="resident"]').dispatchEvent("change");
  await d.locator('.nh-add [data-new="date"]').fill("2026-12-01");
  await d.locator('.nh-add [data-new="kind"]').selectOption("fall");
  await d.locator('.nh-add [data-new="injury"]').fill("Bruised hip");
  await d.locator("[data-nh-add]").click();
  await expect(d.locator(".nh-list")).toContainText("Bruised hip");
  await d.locator('[data-nh="dischargeNoticeOn"]').fill("2026-12-10");
  await d.locator('[data-nh="dischargeNoticeOn"]').dispatchEvent("change");
  await d.locator('[data-nh="dischargeOn"]').fill("2027-01-09");
  await d.locator('[data-nh="dischargeOn"]').dispatchEvent("change");
  await expect(d.locator(".nh-total")).toContainText("2027-01-09");
  await expect(d.locator(".nh-warn")).toContainText("ombudsman");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-nh-doc="appeal"]').click();
  await expect(page.getByText('Drafted "Discharge appeal"')).toBeVisible();
  const r = await page.evaluate(() => AgentTools.call("nursing_home", { set: { recordsAskedOn: "2026-12-18", kind: "nursing" }, add_incidents: [{ date: "2026-12-05", kind: "pressure", photos: true }], draft: "records" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.dates.recordsBy).toBe("2026-12-22");
  expect(r.result.record.incidents.length).toBe(2);
  expect(r.result.drafted).toBe("Request for resident records");
});
