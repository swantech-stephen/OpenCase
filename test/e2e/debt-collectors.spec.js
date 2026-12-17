// Debt collector letters (#823): add a collector, log an early call, see the flag, draft the dispute; agent tool.
const { test, expect, openApp } = require("./helpers");

test("debt collector letters from the menu and the agent", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openDebtCollectors(); });
  const d = page.locator("dialog.app-dialog .debt-collectors");
  const add = d.locator('[data-dc-add="collector"]');
  await add.locator('[name="name"]').fill("Acme Recovery");
  await add.locator('[name="account"]').fill("9876");
  await add.locator('[name="amount"]').fill("1,250");
  await add.locator('[name="noticeReceivedOn"]').fill("2099-01-01");
  await d.locator('[data-dc-go="collector"]').click();
  await expect(d.locator(".dc-item").first()).toContainText("dispute by 2099-01-31");
  const log = d.locator('[data-dc-add="contact"]');
  await log.locator('[name="at"]').fill("2099-01-02T06:45");
  await log.locator('[name="who"]').selectOption("family");
  await log.locator('[name="note"]').fill("called my mom");
  await d.locator('[data-dc-go="contact"]').click();
  await expect(d.locator(".dc-flagged")).toContainText("before 8am");
  await expect(d.locator(".dc-flagged")).toContainText("family member");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-dc-doc="dispute:C1"]').click();
  await expect(page.getByText('Drafted "Debt dispute and validation request to Acme Recovery"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const ok = await AgentTools.call("debt_collectors", { update_collector: { id: "C1", stopSentOn: "2099-01-03" }, add_contact: { collectorId: "C1", at: "2099-01-04T12:00" }, draft: "complaint" }, ctx);
    const bad = await AgentTools.call("debt_collectors", { add_contact: { collectorId: "C7", at: "2099-01-04T12:00" } }, ctx);
    return { drafted: ok.result.drafted, flags: ok.result.flags.length, bad: JSON.stringify(bad) };
  });
  expect(r.drafted).toBe("Debt collector complaint summary");
  expect(r.flags).toBe(2);
  expect(r.bad).toMatch(/collector/);
});
