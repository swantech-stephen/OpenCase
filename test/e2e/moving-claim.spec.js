// Moving company claims (#900): the mover, items, totals, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("moving claim: mover, items, totals, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openMovingClaim(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Moving company claim" });
  const set = async (k, v) => { const i = dialog.locator(`[data-mvc="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await set("mover", "Swift Van Lines");
  await set("deliveredOn", "2020-01-31");
  await dialog.locator('[data-mvc="valuation"]').selectOption("full");
  await dialog.getByLabel("Item", { exact: true }).fill("Oak dresser");
  await dialog.getByLabel("Item value").fill("800");
  await dialog.getByLabel("Repair cost").fill("300");
  await dialog.getByLabel("Weight in pounds").fill("120");
  await dialog.getByRole("button", { name: "Add item" }).click();
  await expect(dialog.locator(".mvc-total")).toContainText("$300.00");
  await expect(dialog.locator(".mvc-stage")).toContainText("2020-10-31");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: written claim" }).click();
  await expect(page.getByText('Drafted "Written claim to the moving company"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const dl = () => DeadlineRules.list(caseData, { now: "2099-02-02" }).some(d => d.id === "mvc-claim");
    const r = await AgentTools.call("moving_claim", { set: { deliveredOn: "2099-01-31" }, add_items: [{ what: "TV", kind: "lost", value: 600 }], draft: "complaint" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { drafted: r.result.drafted, claim: r.result.totals.claim, dl: dl() };
  });
  expect(out).toEqual({ drafted: "FMCSA complaint summary", claim: 90000, dl: true });
});
