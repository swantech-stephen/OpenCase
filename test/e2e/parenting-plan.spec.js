// Parenting plan (#792): children, a schedule with its calendar and overnights, a holiday, the log, drafts, the agent tool
const { test, expect, openApp } = require("./helpers");

test("parenting plan: schedule, overnights, log and drafts", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.caseInfo = { plaintiff: "Alex Roe", defendant: "Sam Doe" }; caseData.partyRole = "PLAINTIFF"; openParentingPlan(); });
  const dialog = page.locator("dialog.app-dialog");
  await dialog.getByLabel("Initials").fill("J.D.");
  await dialog.getByLabel("Born").fill("2018-03-02");
  await dialog.getByRole("button", { name: "Add child" }).click();
  await expect(dialog.getByText("J.D. · born 2018-03-02")).toBeVisible();
  await dialog.getByLabel("Schedule").selectOption("week-on-week-off");
  await dialog.getByLabel("Starts on").fill("2027-01-04");
  await dialog.getByLabel("Starts on").dispatchEvent("change");
  await expect(dialog.locator(".pp-day")).toHaveCount(28);
  await expect(dialog.locator(".pp-overnights")).toContainText("overnights with me");
  await dialog.getByLabel("Holiday").fill("Thanksgiving");
  await dialog.getByLabel("Date (MM-DD)").fill("11-25");
  await dialog.getByRole("button", { name: "Add holiday" }).click();
  await expect(dialog.getByText("Thanksgiving (11-25, 1 night)")).toBeVisible();
  await dialog.getByLabel("Education").selectOption("joint");
  await dialog.locator('[data-pp-log="on"]').fill("2027-02-01");
  await dialog.getByLabel("What happened").selectOption("missed");
  await dialog.getByLabel("Note").fill("No show, no call");
  await dialog.getByRole("button", { name: "Log it" }).click();
  await expect(dialog.locator(".pp-summary")).toContainText("Other parent's time: 1 logged, 1 missed");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: false });
  await dialog.getByRole("button", { name: "Draft the proposed plan" }).click();
  const drafts = await page.evaluate(() => (caseData.drafts || caseData.documents || []).length);
  expect(drafts).toBeGreaterThan(0);
  const html = await page.evaluate(() => ParentingPlan.planHtml(caseData, parentingNames()));
  expect(html).toContain("week on, week off schedule beginning January 4, 2027, with Alex Roe having the first turn");
  expect(html).toContain("Education: decided together");

  const r = await page.evaluate(async () => {
    const ctx = { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) };
    const a = await AgentTools.call("parenting_plan", { exchange: { on: "2027-02-08", who: "them", outcome: "late", minutesLate: 30 } }, ctx);
    const b = await AgentTools.call("parenting_plan", { pattern: "every-day" }, ctx);
    return { late: ParentingPlan.logSummary(caseData).them.late, bad: JSON.stringify(b), kind: CaseKinds.suggest(caseData).id };
  });
  expect(r.late).toBe(1);
  expect(r.bad).toMatch(/error|Unknown schedule/);
  expect(r.kind).toBe("custody");
});
