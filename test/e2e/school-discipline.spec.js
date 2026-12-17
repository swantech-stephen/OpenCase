// School discipline (#861): the action, an IEP, the review date, drafts, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("school discipline: record, review date, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openSchoolDiscipline(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "School discipline" });
  const set = async (k, v) => { const i = dialog.locator(`[data-sdx="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await dialog.locator('[data-sdx="action"]').selectOption("expulsion");
  await set("student", "Sam Doe");
  await set("charge", "fighting in the cafeteria");
  await set("hearingOn", "2099-01-12");
  await expect(dialog.locator(".sdx-due", { hasText: "Hearing 2099-01-12" })).toBeVisible();
  await set("removalOn", "2099-01-02");
  await dialog.locator('[data-sdx="plan"]').selectOption("iep");
  await expect(dialog.locator(".sdx-dates", { hasText: "2099-01-16" })).toBeVisible();
  await expect(dialog.locator(".sdx-warn", { hasText: "manifestation determination review" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: ask for the evidence" }).click();
  await expect(page.getByText('Drafted "Request for the evidence before the discipline hearing"')).toBeVisible();
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Request for the evidence before the discipline hearing").html)).toContain("fighting in the cafeteria");

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("school_discipline", { set: { decisionOn: "2099-01-13", result: "upheld", appealDays: 10 }, draft: "appeal" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { appealBy: r.result.dates.appealBy, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-01-14" }).some(d => d.id === "sdx-appeal") };
  });
  expect(out).toEqual({ appealBy: "2099-01-23", drafted: "Appeal of school discipline decision", dl: true });
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await expect(dialog.getByRole("button", { name: "Special education" })).toBeVisible();
});
