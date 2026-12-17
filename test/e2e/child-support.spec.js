// Child support change (#820): order, incomes then and now, calculator amount vs. the state's test, proof, drafts; agent.
const { test, expect, openApp } = require("./helpers");

test("child support change from the menu and the agent", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openChildSupport(); });
  const d = page.locator("dialog.app-dialog .child-support");
  const set = async (sel, v) => { await d.locator(sel).fill(v); await d.locator(sel).dispatchEvent("change"); };
  await d.locator('[data-cs="state"]').selectOption("TX");
  await set('[data-cs="orderOn"]', "2020-01-15");
  await set('[data-cs="orderAmount"]', "1000");
  await set('[data-cs-side="then:me"]', "5000");
  await set('[data-cs-side="now:me"]', "4000");
  await expect(d.locator(".cs-diff").first()).toHaveText("-20%");
  await set('[data-cs="worksheetAmount"]', "850");
  await expect(d.locator(".cs-total")).toContainText("meets the state's figure");
  await d.locator('[data-cs-proof="P1"]').check();
  await expect(d.locator(".cs-warn")).not.toContainText("Last 3 pay stubs,");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-cs-doc="petition"]').click();
  await expect(page.getByText('Drafted "Outline: petition to modify child support"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const ok = await AgentTools.call("child_support", { set: { state: "FL", now: { other: 3000 }, then: { other: 2500 }, worksheetAmount: 940 }, draft: "review" }, ctx);
    const bad = await AgentTools.call("child_support", { set: { role: "kid" } }, ctx);
    return { drafted: ok.result.drafted, other: ok.result.changes.other, meets: ok.result.changes.meetsPct, bad: JSON.stringify(bad) };
  });
  expect(r.drafted).toBe("Request for child support review");
  expect(r.other).toBe(20);
  expect(r.meets).toBe(false);
  expect(r.bad).toMatch(/payer or receiver/);
});
