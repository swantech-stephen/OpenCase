// Divorce on your own (#881): the record, steps, property and debts, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("divorce: record, items, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.caseInfo.jurisdiction = "TX"; openDivorce(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Divorce on your own" });
  const set = async (k, v) => { const i = dialog.locator(`[data-dvc="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await dialog.locator('[data-dvc="role"]').selectOption("responding");
  await set("spouse", "Sam Lee");
  await set("marriedOn", "2010-06-01");
  await set("servedOn", "2099-03-02");
  await expect(dialog.locator(".dvc-due", { hasText: "Response due 2099-03-23" })).toBeVisible();
  await dialog.locator('[data-dvc="children"]').check();
  await expect(dialog.getByText("Parenting plan (custody and parenting time)")).toBeVisible();
  await dialog.locator('.dvc-add [data-new="what"]').fill("House");
  await dialog.locator('.dvc-add [data-new="value"]').fill("300000");
  await dialog.locator('.dvc-add [data-new="owed"]').fill("200000");
  await dialog.locator('.dvc-add [data-new="type"]').selectOption("marital");
  await dialog.getByRole("button", { name: "Add item" }).click();
  await dialog.getByLabel("Goes to for House").selectOption("me");
  await expect(dialog.locator(".dvc-total", { hasText: "to me $100,000.00" })).toBeVisible();
  await expect(dialog.locator(".dvc-warn", { hasText: "Community property" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: proposed property division" }).click();
  await expect(page.getByText('Drafted "Proposed division of property and debts"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("divorce", { set: { filedOn: "2099-02-20" }, add: [{ kind: "debt", what: "Visa", value: 4000, type: "marital", to: "spouse" }], done: ["response"], draft: "disclosure" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { spouse: r.result.totals.spouse, drafted: r.result.drafted, done: r.result.steps.find(s => s.id === "response").done, dl: DeadlineRules.list(caseData, { now: "2099-03-03" }).some(d => d.id === "dvc-waiting") };
  });
  expect(out).toEqual({ spouse: "-$4,000.00", drafted: "Financial disclosure worksheet", done: true, dl: true });
  await expect(dialog.getByRole("button", { name: "Child support change" })).toBeVisible();
});
