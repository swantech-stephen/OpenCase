// Paternity (#889): the record, steps, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("paternity: record, steps, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.caseInfo.jurisdiction = "TX"; openPaternity(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Paternity" });
  const set = async (k, v) => { const i = dialog.locator(`[data-ptn="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await dialog.locator('[data-ptn="role"]').selectOption("alleged");
  await set("child", "Kai");
  await set("otherParent", "Sam");
  await set("servedOn", "2099-03-02");
  await expect(dialog.locator(".ptn-due", { hasText: "Response due 2099-03-23" })).toBeVisible();
  await dialog.locator('[data-ptn="acknowledged"]').selectOption("yes");
  await set("acknowledgedOn", "2099-02-01");
  await expect(dialog.locator(".ptn-warn", { hasText: "The 60 days to rescind" })).toBeVisible();
  await dialog.locator('[data-ptn-step="response"]').check();
  await expect(dialog.locator(".ptn-due", { hasText: "Rescind by 2099-04-02" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: request for genetic testing" }).click();
  await expect(page.getByText('Drafted "Request for genetic testing"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("paternity", { set: { hearingOn: "2099-05-01" }, done: ["hearing"], draft: "agency" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { drafted: r.result.drafted, test: r.result.steps.find(s => s.id === "hearing").done, dl: DeadlineRules.list(caseData, { now: "2099-03-03" }).some(d => d.id === "ptn-hearing") };
  });
  expect(out).toEqual({ drafted: "Request to the child support agency", test: true, dl: true });
  await expect(dialog.getByRole("button", { name: "Parenting plan" })).toBeVisible();
});
