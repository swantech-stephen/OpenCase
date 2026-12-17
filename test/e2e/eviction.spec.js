// Being evicted (#697): served date and defenses, the 7-day answer deadline, the drafted answer, and the agent's
// eviction_defense tool.
const { test, expect, openApp } = require("./helpers");

test("eviction defense: deadline, defenses, answer, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "GA"; delete caseData.eviction; });

  page.evaluate(() => { openEviction(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Being evicted" });
  await expect(dialog.locator(".ev-warn", { hasText: "Enter the date you got the papers" })).toBeVisible();
  await dialog.locator('[data-ev="servedOn"]').fill("2027-03-06");
  await dialog.locator('[data-ev="servedOn"]').dispatchEvent("change");
  await expect(dialog.locator(".ev-due", { hasText: "Answer due 2027-03-15" })).toBeVisible();
  await dialog.locator('[data-ev="rentClaimed"]').fill("1250");
  await dialog.locator('[data-ev="rentClaimed"]').dispatchEvent("change");
  await dialog.locator('[data-ev-defense="repairs"]').check();
  await expect(dialog.locator(".ev-warn", { hasText: "44-7-13" })).toBeVisible();
  await dialog.locator('[data-ev="facts"]').fill("Asked for the roof repair in writing on Jan 3.");
  await dialog.locator('[data-ev="facts"]').dispatchEvent("change");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the answer" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Answer to the eviction"));
  const html = await page.evaluate(() => caseData.drafts.find(d => d.title === "Answer to the eviction").html);
  expect(html).toContain("$1,250.00 claimed");
  expect(html).toContain("failed to keep the premises in repair");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("eviction_defense").run({ answeredOn: "2027-03-10", judgmentOn: "2027-04-01", judgmentFor: "landlord" }, ctx);
    return { r, appeal: DeadlineRules.list(caseData, { now: "2027-04-01" }).find(e => e.id === "eviction-appeal")?.due };
  });
  expect(out.r.result.defenses).toEqual(["repairs"]);
  expect(out.r.result.appealDue).toBe("2027-04-08");
  expect(out.appeal).toBe("2027-04-08");
});
