// Workers' comp claim (#822): injury, deadlines, a visit and a check, drafts; agent tool.
const { test, expect, openApp } = require("./helpers");

test("workers' comp claim from the menu and the agent", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openWorkersComp(); });
  const d = page.locator("dialog.app-dialog .workers-comp");
  const set = async (k, v) => { await d.locator(`[data-wc="${k}"]`).fill(v); await d.locator(`[data-wc="${k}"]`).dispatchEvent("change"); };
  await d.locator('[data-wc="state"]').selectOption("GA");
  await set("injuredOn", "2099-01-02");
  await set("how", "fell off a ladder");
  await set("employer", "Acme");
  await expect(d.locator(".wc-total")).toContainText("Notice to employer by 2099-02-01");
  await expect(d.locator(".wc-total")).toContainText("claim by 2100-01-02");
  const visit = d.locator('[data-wc-add="visit"]');
  await visit.locator('[name="on"]').fill("2099-01-03");
  await visit.locator('[name="provider"]').fill("Dr. A");
  await visit.locator('[name="restrictions"]').fill("light duty");
  await d.locator('[data-wc-go="visit"]').click();
  await expect(d.locator(".wc-list").first()).toContainText("light duty");
  const check = d.locator('[data-wc-add="check"]');
  await check.locator('[name="on"]').fill("2099-01-20");
  await check.locator('[name="amount"]').fill("540");
  await d.locator('[data-wc-go="check"]').click();
  await expect(d.locator(".wc-total")).toContainText("paid so far $540.00");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-wc-doc="notice"]').click();
  await expect(page.getByText('Drafted "Written notice of work injury"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const ok = await AgentTools.call("workers_comp", { set: { deniedOn: "2099-02-01", weeklyWage: 900 }, add_check: { on: "2099-01-27", amount: 600 }, draft: "hearing" }, ctx);
    const bad = await AgentTools.call("workers_comp", { add_visit: { on: "soon" } }, ctx);
    return { drafted: ok.result.drafted, paid: ok.result.totals.paid, weekly: ok.result.totals.estimateWeekly, bad: JSON.stringify(bad) };
  });
  expect(r.drafted).toBe("Outline: workers' comp hearing request");
  expect(r.paid).toBe(114000);
  expect(r.weekly).toBe(60000);
  expect(r.bad).toMatch(/Visit date/);
});
