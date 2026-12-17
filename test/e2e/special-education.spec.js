// Special education (#837): the evaluation deadline, the log, a draft, and the agent tool
const { test, expect, openApp } = require("./helpers");

test("special education: deadlines, log, drafts and agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openSpecialEducation(); });
  const d = page.locator("dialog.app-dialog .special-education");
  await expect(d).toBeVisible();
  await d.locator('[data-sped="child"]').fill("J.D.");
  await d.locator('[data-sped="child"]').dispatchEvent("change");
  await d.locator('[data-sped="consentOn"]').fill("2026-10-01");
  await d.locator('[data-sped="consentOn"]').dispatchEvent("change");
  await expect(d.locator(".sped-total")).toContainText("2026-11-30");
  await d.locator('[data-new="date"]').fill("2026-10-05");
  await d.locator('[data-new="kind"]').selectOption("call");
  await d.locator('[data-new="note"]').fill("Coordinator said testing starts soon");
  await d.locator("[data-sped-add]").click();
  await expect(d.locator(".sped-log")).toContainText("Coordinator said testing starts soon");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-sped-doc="eval"]').click();
  await expect(page.getByText('Drafted "Request for a special education evaluation"')).toBeVisible();
  const r = await page.evaluate(() => AgentTools.call("special_education", { set: { recordsAskedOn: "2026-12-01" }, add_log: [{ date: "2026-12-02", kind: "email", note: "Sent records request" }], draft: "complaint" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.dates.recordsBy).toBe("2027-01-15");
  expect(r.result.child.log.length).toBe(2);
  expect(r.result.drafted).toBe("Special education complaint outline");
});
