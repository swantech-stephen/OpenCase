// Slip and fall or dog bite (#891): the record, losses, the dog-bite rule, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("premises injury: record, losses, dog rule, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openPremisesInjury(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Slip and fall or dog bite" });
  const set = async (k, v) => { const i = dialog.locator(`[data-pmi="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await dialog.locator('[data-pmi="kind"]').selectOption("dog");
  await dialog.locator('[data-pmi="state"]').selectOption("CA");
  await set("date", "2099-01-10");
  await set("dogOwner", "Sam");
  await expect(dialog.locator(".pmi-due", { hasText: "2101-01-10" })).toBeVisible();
  await expect(dialog.locator(".pmi-warn", { hasText: "Cal. Civ. Code § 3342" })).toBeVisible();
  await dialog.getByLabel("Amount in dollars").fill("1200");
  await dialog.getByRole("button", { name: "Add loss" }).click();
  await expect(dialog.locator(".pmi-total", { hasText: "$1,200.00" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: notice of claim" }).click();
  await expect(page.getByText('Drafted "Notice of injury claim"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("premises_injury", { set: { demandSentOn: "2099-03-01", demandDays: 30 }, add_losses: [{ kind: "wages", amount: 400 }], draft: "demand" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { drafted: r.result.drafted, total: r.result.totals.total, rule: r.result.dogRule.rule, dl: DeadlineRules.list(caseData, { now: "2099-03-02" }).some(d => d.id === "pmi-demand") };
  });
  expect(out).toEqual({ drafted: "Demand for payment of injury claim", total: 160000, rule: "strict", dl: true });
  await expect(dialog.getByRole("button", { name: "Medical bills", exact: true })).toBeVisible();
});
