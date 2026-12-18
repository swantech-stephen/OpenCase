// Jury demand (#660): from the Case menu, enter the last pleading, see the deadline and the count split, draft the
// demand; past the deadline, the motion for a jury trial; and the agent's jury_demand tool.
const { test, expect, openApp } = require("./helpers");

test("jury demand: deadline, counts, the demand and the late motion", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "US"; caseData.caseInfo.courtType = ""; CaseDocs.complaint(caseData) && (CaseDocs.complaint(caseData).pages = []); });

  await page.locator("details.menu summary", { hasText: "Discovery & court" }).first().click();
  await page.getByRole("button", { name: /Jury demand/ }).click();
  const dialog = page.locator("dialog.app-dialog", { hasText: "Jury demand" });
  await expect(dialog.locator(".jd-status")).toContainText("No jury demand on record");
  const soon = await page.evaluate(() => new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10));
  await dialog.locator('[data-jd="lastPleading"]').fill("Answer");
  await dialog.locator('[data-jd="lastPleading"]').dispatchEvent("change");
  await dialog.locator('[data-jd="lastPleadingOn"]').fill(soon);
  await dialog.locator('[data-jd="lastPleadingOn"]').dispatchEvent("change");
  await expect(dialog.locator(".jd-status")).toContainText("due");
  await expect(dialog.locator(".jd-counts li").first()).toContainText("Jury");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  expect(await page.evaluate(() => DeadlineRules.list(caseData).some(d => d.id === "jury-demand"))).toBe(true);

  await dialog.getByRole("button", { name: "Draft jury demand" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Jury demand"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Jury demand").html)).toContain("38(b)");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  await dialog.locator('[data-jd="lastPleadingOn"]').fill("2025-01-01");
  await dialog.locator('[data-jd="lastPleadingOn"]').dispatchEvent("change");
  await expect(dialog.locator(".jd-missing")).toContainText("39(b)");
  await dialog.locator("[data-jd-reason]").fill("I am representing myself and did not know of the rule.");
  await dialog.getByRole("button", { name: "Draft motion for jury trial" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Motion for jury trial"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion for jury trial").html)).toContain("did not know of the rule");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => AgentTools.call("jury_demand", { filedOn: "2025-01-10" }, { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(out.result.onRecord.map(r => r.where)).toContain("separate");
});
