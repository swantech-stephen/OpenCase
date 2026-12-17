// Benefits fair hearing (#814): notices, keep-benefits date, proof, drafts and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("benefits hearing: notices, deadlines, proof, drafts, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openBenefitsHearing(); });
  const d = page.locator("dialog.app-dialog .benefits-hearing");
  const add = d.locator('[data-bh-add="notice"]');
  await add.locator('[name="noticeOn"]').fill("2099-01-01");
  await add.locator('[name="effectiveOn"]').fill("2099-01-15");
  await add.locator('[name="reason"]').fill("income over limit");
  await d.locator('[data-bh-go="notice"]').click();
  await expect(d.locator(".bh-item").first()).toContainText("keep benefits: ask by 2099-01-14");
  await expect(d.locator(".bh-item").first()).toContainText("hearing request by 2099-04-01");
  await d.locator('[data-bh-suggest="Utility bills"]').click();
  await expect(d.locator(".bh-warn")).toContainText("Still to gather: Utility bills");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-bh-doc="request:N1"]').click();
  await expect(page.getByText('Drafted "Fair hearing request: SNAP"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) };
    const ok = await AgentTools.call("benefits_hearing", { update_notice: { id: "N1", requestedOn: "2099-01-05" }, draft: "statement", target: "N1" }, ctx);
    const bad = await AgentTools.call("benefits_hearing", { add_notice: { program: "lottery", noticeOn: "2099-01-01" } }, ctx);
    return { drafted: ok.result.drafted, requested: ok.result.dates[0].requested, bad: JSON.stringify(bad) };
  });
  expect(r.drafted).toBe("Hearing statement: SNAP");
  expect(r.requested).toBe(true);
  expect(r.bad).toMatch(/Program is one of/);
});
