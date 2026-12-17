// Motion to dismiss (Rule 12) (#713): waivable defenses flagged, the outline drafted, and the responding side's
// 21-day amendment deadline from the rule_12_defenses tool.
const { test, expect, openApp } = require("./helpers");

test("rule 12: waiver warning, outline, responding side via the tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "US"; delete caseData.rule12; });

  page.evaluate(() => { openRule12(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Motion to dismiss (Rule 12)" });
  await dialog.locator('[data-r12-applies="service"]').selectOption("yes");
  await dialog.locator('[data-r12-applies="claim"]').selectOption("yes");
  await expect(dialog.locator('[data-r12-raised="service"]')).toBeChecked();
  await dialog.locator('[data-r12-raised="service"]').uncheck();
  await expect(dialog.locator(".r12-warn", { hasText: "Insufficient service of process applies but isn't checked as raised" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Outline the motion" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Motion to dismiss"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion to dismiss").html)).toContain("Ashcroft v. Iqbal");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("rule_12_defenses").run({ side: "responding", theirMotionOn: "2027-05-03", addArgs: [{ ground: "claim", text: "The complaint is conclusory and fails to allege facts.", amend: true }] }, ctx);
    const e = DeadlineRules.list(caseData, { now: "2027-05-04" }).find(x => x.id === "rule12-amend");
    return { due: r.result.amendDue, listed: e && e.due };
  });
  expect(out).toEqual({ due: "2027-05-24", listed: "2027-05-24" });
});
