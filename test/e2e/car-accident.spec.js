// Car accident damage (#855): the crash, damages, time limit, drafts, links and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("car accident: record, damages, limit, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openCarAccident(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Car accident damage" });
  const set = async (k, v) => { const i = dialog.locator(`[data-cwr="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await set("date", "2099-06-01");
  await dialog.locator('[data-cwr="state"]').selectOption("GA");
  await expect(dialog.locator(".cwr-due", { hasText: "2103-06-01" })).toBeVisible();
  await set("otherDriver", "J. Smith");
  await set("otherInsurer", "Acme Mutual");
  const add = dialog.locator('.cwr-add[data-list="damage"]');
  await add.locator('[data-new="kind"]').selectOption("repair");
  await add.locator('[data-new="amount"]').fill("2450");
  await add.locator('[data-new="note"]').fill("Main St Body Shop");
  await dialog.getByRole("button", { name: "Add damage" }).click();
  await add.locator('[data-new="kind"]').selectOption("rental");
  await add.locator('[data-new="amount"]').fill("300");
  await dialog.getByRole("button", { name: "Add damage" }).click();
  await expect(dialog.locator(".cwr-total", { hasText: "$2,750.00" })).toBeVisible();
  await dialog.locator('[data-cwr="injured"]').check();
  await expect(dialog.locator(".cwr-warn", { hasText: "Injury claims" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: demand letter" }).click();
  await expect(page.getByText('Drafted "Demand for payment of car damage"')).toBeVisible();
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Demand for payment of car damage").html)).toContain("$2,750.00");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("car_accident", { set: { status: "offered", offer: 1000 }, add_damages: [{ kind: "towing", amount: 150 }], draft: "smallclaims" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { total: r.result.totals.total, offer: r.result.record.offer, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-07-01" }).some(d => d.id === "cwr-limit") };
  });
  expect(out).toEqual({ total: 290000, offer: 100000, drafted: "Small claims statement of claim: car damage", dl: true });
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await dialog.getByRole("button", { name: "Small claims", exact: true }).click();
  await expect(page.locator("dialog.app-dialog", { hasText: "Small claims" }).first()).toBeVisible();
});
