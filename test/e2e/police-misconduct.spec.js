// Police misconduct (#870): the incident, officers, video, drafts, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("police misconduct: record, officers, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.caseInfo.jurisdiction = "GA"; openPoliceMisconduct(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Police misconduct" });
  const set = async (k, v) => { const i = dialog.locator(`[data-pmc="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await set("happenedOn", "2099-06-01");
  await expect(dialog.locator(".pmc-due", { hasText: "2101-06-01" })).toBeVisible();
  await set("agency", "Example Police Department");
  await dialog.locator('[data-pmc="agencyKind"]').selectOption("city");
  await dialog.locator('[data-pmc="force"]').check();
  await set("narrative", "pushed me to the ground");
  await dialog.locator('[data-pmc="bodycam"]').check();
  await expect(dialog.locator(".pmc-warn", { hasText: "preservation demand" })).toBeVisible();
  await dialog.locator('.pmc-add [data-new="name"]').fill("Officer Doe");
  await dialog.locator('.pmc-add [data-new="badge"]').fill("1234");
  await dialog.getByRole("button", { name: "Add officer" }).click();
  await expect(dialog.locator(".pmc-list", { hasText: "badge 1234" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: complaint to internal affairs" }).click();
  await expect(page.getByText('Drafted "Complaint about officer conduct"')).toBeVisible();
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Complaint about officer conduct").html)).toContain("pushed me to the ground");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("police_misconduct", { set: { charged: "pending", piYears: 3 }, add: [{ car: "57" }], draft: "records" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { officers: r.result.record.officers.length, limit: r.result.dates.limitBy, warn: r.result.warnings.some(w => /criminal defense lawyer/.test(w)), drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-06-02" }).some(d => d.id === "pmc-preserve") };
  });
  expect(out).toEqual({ officers: 2, limit: "2102-06-01", warn: true, drafted: "Public records request: police reports and video", dl: true });
  await expect(dialog.getByRole("button", { name: "Claim against a government" })).toBeVisible();
});
