// Protect my money from garnishment (#714): the record, exempt sources, the wage limit, the drafted claim, and the
// agent's garnishment_exemptions tool putting the claim deadline on Deadlines.
const { test, expect, openApp } = require("./helpers");

test("garnishment exemptions: sources, wage limit, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "GA"; delete caseData.garnishment; });

  page.evaluate(() => { openGarnishmentExemptions(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Protect my money from garnishment" });
  const set = async (k, v) => { await dialog.locator(`[data-ge="${k}"]`).fill(v); await dialog.locator(`[data-ge="${k}"]`).dispatchEvent("change"); };
  await set("garnishee", "First Community Bank");
  await set("claimDue", "2027-03-20");
  await set("held", "1200");
  await expect(dialog.locator(".ge-due", { hasText: "Claim exemptions by 2027-03-20" })).toBeVisible();
  await dialog.locator('[data-ge-new="kind"]').selectOption("socialSecurity");
  await dialog.locator('[data-ge-new="amount"]').fill("943");
  await dialog.locator('[data-ge-new="note"]').fill("deposited March 3");
  await dialog.locator("[data-ge-add]").click();
  await expect(dialog.locator(".ge-sources li", { hasText: "Social Security or SSI" })).toBeVisible();
  await expect(dialog.locator(".ge-warn", { hasText: "31 C.F.R. part 212" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Write to the bank" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Letter to the bank about garnished funds"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Letter to the bank about garnished funds").html)).toContain("First Community Bank");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await dialog.locator('[data-ge="kind"]').selectOption("wages");
  await set("weeklyPay", "1000");
  await expect(dialog.locator(".ge-limit", { hasText: "$250.00" })).toBeVisible();
  await dialog.getByRole("button", { name: "Draft the claim of exemption" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Claim of exemption from garnishment"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Claim of exemption from garnishment").html)).toContain("42 U.S.C. § 407");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("garnishment_exemptions").run({ addSources: [{ kind: "support", amount: "200" }], claimFiledOn: "2027-03-15" }, ctx);
    const e = DeadlineRules.list(caseData, { now: "2027-03-16" }).find(x => x.id === "garnishment-claim");
    return { n: r.result.sources.length, max: r.result.wageLimit.maxTaken, done: e && e.done };
  });
  expect(out).toEqual({ n: 2, max: 25000, done: true });
});
