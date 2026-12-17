// Disability appeal (#813): decisions and deadlines, sources, the hearing evidence date, drafts and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("disability appeal: deadlines, sources, drafts, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openDisabilityAppeal(); });
  const d = page.locator("dialog.app-dialog .disability-appeal");
  const dec = d.locator('[data-da-add="decision"]');
  await dec.locator('[name="noticeOn"]').fill("2099-01-10");
  await d.locator('[data-da-go="decision"]').click();
  await expect(d.locator(".da-total").first()).toContainText("Reconsideration (SSA-561) by 2099-03-16");
  const src = d.locator('[data-da-add="source"]');
  await src.locator('[name="name"]').fill("Dr. Lee");
  await src.locator('[name="treats"]').fill("back pain");
  await d.locator('[data-da-go="source"]').click();
  await expect(d.locator(".da-warn")).toContainText("Dr. Lee: records not asked for yet");
  await d.locator('[data-da="hearingOn"]').fill("2099-06-15");
  await d.locator('[data-da="hearingOn"]').press("Tab");
  await expect(d.locator(".da-total").nth(1)).toContainText("send all evidence by 2099-06-08");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-da-doc="records:M1"]').click();
  await expect(page.getByText('Drafted "Medical records request to Dr. Lee"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) };
    const ok = await AgentTools.call("disability_appeal", { update_decision: { id: "D1", appealedOn: "2099-02-01" }, draft: "outline" }, ctx);
    const bad = await AgentTools.call("disability_appeal", { add_decision: { level: "supreme" } }, ctx);
    return { drafted: ok.result.drafted, appealed: ok.result.appeals[0].appealedOn, bad: JSON.stringify(bad) };
  });
  expect(r.drafted).toBe("Disability hearing outline");
  expect(r.appealed).toBe("2099-02-01");
  expect(r.bad).toMatch(/Level is one of/);
});
