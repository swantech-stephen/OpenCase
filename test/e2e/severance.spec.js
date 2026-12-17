// Severance agreement review (#946): dates for a worker over 40, the release checklist, counters, drafts and the agent tool
const { test, expect, openApp } = require("./helpers");

test("severance: OWBPA dates, what the release reaches, counters and drafts", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.wageClaim = { employer: "Acme", weeks: [{ start: "2026-01-05", hours: 52 }] }; openSeverance(); });
  const d = page.locator("dialog.app-dialog .severance");
  await d.getByLabel("Employer", { exact: true }).fill("Acme Corp");
  await d.getByLabel("Employer", { exact: true }).dispatchEvent("change");
  await d.getByLabel("Agreement given to you").fill("2099-03-02");
  await d.getByLabel("Are you 40 or older?").selectOption("yes");
  await d.getByLabel("Part of a group layoff?").selectOption("yes");
  await expect(d.locator(".sev-dates")).toContainText("Consider until 2099-04-16 (45 days)");
  await d.getByLabel("Non-compete", { exact: true }).check();
  await d.getByLabel("Refers by name to the Age Discrimination in Employment Act (ADEA)").check();
  await expect(d.locator(".sev-release")).toContainText("Unpaid wages and overtime");
  await d.getByRole("button", { name: /^Add: Remove the non-compete/ }).click();
  await d.getByLabel("Your own ask").fill("Pay 12 weeks instead of 8");
  await d.getByRole("button", { name: "Add", exact: true }).last().click();
  await expect(d.locator(".sev-counters li")).toHaveCount(2);
  await expect(d.locator(".sev-warn")).toContainText("advises you in writing to consult a lawyer");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: false });
  await d.getByRole("button", { name: "Draft: counter-proposal" }).click();
  await expect(page.getByText('Drafted "Severance counter-proposal: Acme Corp"')).toBeVisible();

  const r = await page.evaluate(async () => {
    const ctx = { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) };
    const out = await AgentTools.call("severance", { set: { signedOn: "2099-03-10", amount: 9000 }, draft: "questions" }, ctx);
    const bad = await AgentTools.call("severance", { set: { over40: "maybe" } }, ctx);
    return { revokeBy: out.result.dates.revokeBy, amount: out.result.record.amount, drafted: out.result.drafted, bad: JSON.stringify(bad), kinds: DeadlineRules.list(caseData, { now: new Date("2099-03-11T12:00:00Z") }).filter(e => e.kind === "severance").map(e => e.id) };
  });
  expect(r).toEqual({ revokeBy: "2099-03-17", amount: 900000, drafted: "Severance questions: Acme Corp", bad: expect.stringMatching(/yes or no/), kinds: ["sev-revoke"] });
});
