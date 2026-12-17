// Fix a typo in an order or judgment (#752): pick a ruling, add a mistake, see a flag, draft, and the tool.
const { test, expect, openApp } = require("./helpers");

test("clerical correction: pick, add, flag, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { delete caseData.clericalCorrection; caseData.rulings = [{ id: "R1", title: "Final Judgment", kind: "judgment", enteredOn: "2099-02-01", grounds: [] }]; });

  page.evaluate(() => { openClericalCorrection(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Fix a typo in an order or judgment" });
  await dialog.locator('[data-kc-set="rulingId"]').selectOption("R1");
  await expect(dialog.locator('[data-kc-set="title"]')).toHaveValue("Final Judgment");
  await dialog.locator('[data-kc-new="says"]').fill("$4,000");
  await dialog.locator('[data-kc-new="should"]').fill("$4,000 plus attorney fees");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator('[data-kc="K1"] .kc-flags')).toContainText("change to what the court decided");
  await dialog.locator('[data-kc-new="says"]').fill("Jon Smyth");
  await dialog.locator('[data-kc-new="should"]').fill("John Smith");
  await dialog.locator('[data-kc-new="source"]').fill("the complaint's caption");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator('[data-kc="K2"]')).not.toHaveClass(/kc-flag/);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.locator('[data-kc="K1"]').getByRole("button", { name: "Remove" }).click();
  await expect(dialog.locator("[data-kc]")).toHaveCount(1);
  await page.evaluate(() => draftClericalCorrection("order"));
  expect(await page.evaluate(() => JSON.stringify(caseData.drafts).includes("ORDER CORRECTING CLERICAL MISTAKES"))).toBe(true);
  await page.keyboard.press("Escape");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const t = AgentTools.get("clerical_correction");
    const r = await t.run({ mistakes: [{ says: "2099-01-31", should: "2099-02-01", source: "the docket" }], draft: "motion" }, ctx);
    const bad = await t.run({ mistakes: [{ says: "x" }] }, ctx);
    return { n: r.result.mistakes.length, drafted: r.result.drafted.title, bad: bad.error };
  });
  expect(out).toEqual({ n: 2, drafted: "Motion to Correct Clerical Mistakes", bad: "Say what it says now and what it should say." });
});
