// Name change (#815): fill the details, see the dates, mark an agency done and draft the petition; agent tool too.
const { test, expect, openApp } = require("./helpers");

test("name change from the menu and the agent", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openNameChange(); });
  const d = page.locator("dialog.app-dialog .name-change");
  await d.locator('[data-nc="state"]').selectOption("GA");
  await d.locator('[data-nc="currentName"]').fill("Sam Roe");
  await d.locator('[data-nc="currentName"]').dispatchEvent("change");
  await d.locator('[data-nc="newName"]').fill("Sam Smith");
  await d.locator('[data-nc="newName"]').dispatchEvent("change");
  await d.locator('[data-nc="filedOn"]').fill("2026-03-02");
  await d.locator('[data-nc="filedOn"]').dispatchEvent("change");
  await expect(d.locator(".nc-dates")).toContainText("2026-03-09");
  await expect(d.locator(".nc-warn")).toContainText("19-12-1");
  await d.locator('[data-nc="orderOn"]').fill("2026-04-10");
  await d.locator('[data-nc="orderOn"]').dispatchEvent("change");
  await expect(d.locator(".nc-item")).toHaveCount(10);
  await d.locator('[data-nc-agency="G1"]').check();
  await expect(d.locator(".nc-item").first()).toContainText("done");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-nc-doc="petition"]').click();
  await expect(page.getByText('Drafted "Outline: petition to change name"')).toBeVisible();
  const r = await page.evaluate(() => AgentTools.call("name_change", { set: { person: "child", otherParent: "Pat Roe" }, draft: "agency", agency_id: "G2" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.drafted).toMatch(/Driver/);
  expect(r.result.warnings.join(" ")).toMatch(/hasn't consented/);
});
