// Fair housing (#844): basis, an event, an accommodation request and its follow-up, drafts and the agent tool
const { test, expect, openApp } = require("./helpers");

test("fair housing: record, windows, drafts and agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openFairHousing(); });
  const d = page.locator("dialog.app-dialog .fair-housing");
  await expect(d).toBeVisible();
  await d.locator('[data-fh="provider"]').fill("Oak Apartments");
  await d.locator('[data-fh="provider"]').dispatchEvent("change");
  await d.locator('[data-fh-basis="disability"]').check();
  const ev = d.locator('[data-fh-group="event"]');
  await ev.locator('[data-new="date"]').fill("2026-12-05");
  await ev.locator('[data-new="note"]').fill("Manager said no animals, period");
  await d.locator('[data-fh-add="event"]').click();
  const acc = d.locator('[data-fh-group="acc"]');
  await acc.locator('[data-new="what"]').fill("Assistance animal");
  await acc.locator('[data-new="askedOn"]').fill("2026-12-01");
  await d.locator('[data-fh-add="acc"]').click();
  await expect(d.locator(".fh-list").nth(1)).toContainText("Assistance animal");
  await expect(d.locator(".fh-total")).toContainText("2027-12-05");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-fh-doc="followup"]').click();
  await expect(page.getByText('Drafted "Accommodation request follow-up"')).toBeVisible();
  const r = await page.evaluate(() => AgentTools.call("fair_housing", { add_requests: [{ what: "Reserved parking", askedOn: "2026-12-02", answer: "denied", answeredOn: "2026-12-10" }], draft: "hud" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.dates.hudBy).toBe("2027-12-10");
  expect(r.result.drafted).toBe("Housing discrimination complaint outline");
});
