// Identity theft (#812): steps, bureaus, accounts, letters and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("identity theft: steps, bureaus, accounts, letters, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openIdentityTheft(); });
  const d = page.locator("dialog.app-dialog .identity-theft");
  await d.locator('[data-it="ftcReportOn"]').fill("2026-01-03");
  await d.locator('[data-it="ftcReportOn"]').press("Tab");
  await expect(d.locator(".it-steps .it-done")).toContainText("FTC identity theft report");
  await d.locator('[data-it-b="equifax:alertOn"]').fill("2026-01-04");
  await d.locator('[data-it-b="equifax:alertOn"]').press("Tab");
  await expect(d.locator(".it-steps .it-done")).toHaveCount(2);
  const add = d.locator(".it-add");
  await add.locator('[name="company"]').fill("Big Bank");
  await add.locator('[name="account"]').fill("4111222233334444");
  await add.locator('[name="amount"]').fill("1250");
  await d.locator("[data-it-go]").click();
  await expect(d.locator(".it-total")).toContainText("$1,250.00");
  await expect(d.locator(".it-warn")).toContainText("Big Bank: not disputed yet");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-it-letter="block:experian"]').click();
  await expect(page.getByText('Drafted "Identity theft block request to Experian"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) };
    const ok = await AgentTools.call("identity_theft", { update_account: { id: "F1", disputedOn: "2026-01-06" }, letter: "dispute", target: "F1" }, ctx);
    const bad = await AgentTools.call("identity_theft", { bureau: { bureau: "acme" } }, ctx);
    return { drafted: ok.result.drafted, status: ok.result.theft.accounts[0].status, bad: JSON.stringify(bad) };
  });
  expect(r.drafted).toBe("Identity theft dispute to Big Bank");
  expect(r.status).toBe("disputed");
  expect(r.bad).toMatch(/Bureau is one of/);
});
