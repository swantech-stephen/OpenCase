// Guardianship (#882): the record, options, a relative, property, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("guardianship: record, relatives, property, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.caseInfo.jurisdiction = "FL"; openGuardianship(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Guardianship" });
  const set = async (k, v) => { const i = dialog.locator(`[data-gdn="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await dialog.locator('[data-gdn="role"]').selectOption("petitioner");
  await set("person", "Ann Lee");
  await dialog.locator('[data-gdn="scope"]').selectOption("full");
  await dialog.locator('[data-gdn-tried="poa"]').check();
  await set("appointedOn", "2099-05-01");
  await expect(dialog.locator(".gdn-due", { hasText: "Inventory due 2099-06-30" })).toBeVisible();
  const rel = dialog.locator('.gdn-add[data-group="relative"]');
  await rel.locator('[data-new="name"]').fill("Bob Lee");
  await rel.locator('[data-new="relation"]').fill("son");
  await rel.getByRole("button", { name: "Add relative" }).click();
  await expect(dialog.locator(".gdn-warn", { hasText: "1 relative hasn't been sent notice" })).toBeVisible();
  const n = dialog.getByLabel("Notice sent to Bob Lee"); await n.fill("2099-04-01"); await n.dispatchEvent("change");
  await expect(dialog.locator(".gdn-warn", { hasText: "hasn't been sent notice" })).toHaveCount(0);
  const asset = dialog.locator('.gdn-add[data-group="asset"]');
  await asset.locator('[data-new="what"]').fill("Checking");
  await asset.locator('[data-new="value"]').fill("12500");
  await asset.getByRole("button", { name: "Add" }).click();
  await expect(dialog.locator(".gdn-total", { hasText: "Property $12,500.00" })).toBeVisible();
  await expect(dialog.locator(".gdn-warn", { hasText: "Fla. Stat." })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: petition worksheet" }).click();
  await expect(page.getByText('Drafted "Worksheet: petition for guardianship"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("guardianship", { assets: [{ what: "Pension", income: 900 }], done: ["petition", "letters"], draft: "report" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { income: r.result.totals.income, drafted: r.result.drafted, letters: r.result.steps.find(s => s.id === "letters").done, dl: DeadlineRules.list(caseData, { now: "2099-05-02" }).some(d => d.id === "gdn-inventory") };
  });
  expect(out).toEqual({ income: "$900.00", drafted: "Outline: guardian's annual report", letters: true, dl: true });
  await expect(dialog.getByRole("button", { name: "Elder financial exploitation" })).toBeVisible();
});
