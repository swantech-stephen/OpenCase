// Illegal lockout (#872): what happened, steps, losses, drafts, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("illegal lockout: record, losses, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.caseInfo.jurisdiction = "CA"; openIllegalLockout(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Locked out by a landlord" });
  const set = async (k, v) => { const i = dialog.locator(`[data-ilk="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await set("happenedOn", "2099-05-01");
  await set("landlord", "Acme Rentals");
  await set("address", "1 Elm St");
  await dialog.locator('[data-ilk="courtOrder"]').selectOption("none");
  await dialog.locator('[data-ilk="locks"]').check();
  await dialog.locator('[data-ilk="utilities"]').check();
  await set("shutOff", "power");
  await expect(dialog.locator(".ilk-warn", { hasText: "Cal. Civ. Code § 789.3" })).toBeVisible();
  await dialog.locator('.ilk-add [data-new="what"]').fill("Hotel, 2 nights");
  await dialog.locator('.ilk-add [data-new="amount"]').fill("240");
  await dialog.getByRole("button", { name: "Add loss" }).click();
  await expect(dialog.locator(".ilk-total", { hasText: "$240.00" })).toBeVisible();
  await set("demandSentOn", "2099-05-02");
  await expect(dialog.locator(".ilk-due", { hasText: "2099-05-03" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: demand to restore access" }).click();
  await expect(page.getByText('Drafted "Demand to restore access"')).toBeVisible();
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Demand to restore access").html)).toContain("restore the service");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("illegal_lockout", { set: { hearingOn: "2099-05-06" }, add: [{ what: "Spoiled food", amount: 60 }], draft: "damages" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { total: r.result.total, state: r.result.state.id, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-05-02" }).some(d => d.id === "ilk-hearing") };
  });
  expect(out).toEqual({ total: "$300.00", state: "CA", drafted: "Losses from the lockout", dl: true });
  await expect(dialog.getByRole("button", { name: "Emergency relief" })).toBeVisible();
});
