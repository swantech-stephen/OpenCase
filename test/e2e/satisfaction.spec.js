// Judgment paid: clear the record (#767): from Collect a judgment, record where it was recorded, draft the satisfaction
const { test, expect, openApp } = require("./helpers");

test("satisfaction of judgment", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.drafts = []; caseData.satisfaction = {};
    caseData.judgment = { amount: 500000, costs: 0, enteredOn: "2026-01-05", against: "Acme LLC", rate: 0, payments: [{ id: "P1", on: "2026-03-01", amount: 500000 }], steps: {} };
    renderAll(); openJudgmentCollection();
  });
  await page.getByRole("button", { name: "Paid? Clear the record" }).click();
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".satisfaction") });
  await expect(dlg.locator(".sat-standing")).toContainText("paid");
  await dlg.locator('[data-new="where"]').fill("Fulton County deed records");
  await dlg.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dlg.locator(".sat-record")).toContainText("Fulton County deed records");
  await expect(dlg.locator(".sat-warn")).toContainText("file a satisfaction");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dlg.getByRole("button", { name: "Draft the satisfaction" }).click();
  await page.waitForFunction(() => caseData.drafts.some(d => d.title === "Satisfaction of Judgment"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Satisfaction of Judgment").html)).toContain("Fulton County deed records");
  const r = await page.evaluate(async () => AgentTools.get("satisfaction_of_judgment").run({ side: "debtor", draft: "demand" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.drafted).toBe("Request for satisfaction of judgment");
  expect(r.result.paidInFull).toBe(true);
});
