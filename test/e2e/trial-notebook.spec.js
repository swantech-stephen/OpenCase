// Trial notebook (#490): the menu opens it, gaps show up front, a draft can be saved, and the agent tool reports gaps.
const { test, expect, openApp } = require("./helpers");

test("trial notebook lists the gaps, picks tabs and saves a draft", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); });
  await page.evaluate(() => { openTrialNotebook(); });
  const dlg = page.locator(".trial-notebook");
  await expect(dlg.locator(":scope > .tn-gaps")).toContainText("Still to do before trial");
  await expect(dlg.locator(":scope > .tn-gaps")).toContainText("authenticate");
  await dlg.locator('[data-tn-section="notes"]').uncheck();
  await dlg.locator(".tn-preview summary").click();
  await expect(dlg.locator(".tn-preview [data-tab]")).toHaveCount(8);
  await page.screenshot({ path: process.env.TN_SHOT || "test-results/trial-notebook.png" });
  await dlg.locator("[data-tn-draft]").click();
  await page.keyboard.press("Escape");
  const draft = await page.evaluate(() => caseData.drafts[0]);
  expect(draft.type).toBe("trial-notebook");
  expect(draft.title).toMatch(/^Trial notebook: /);
  const r = await page.evaluate(() => AgentTools.get("trial_notebook").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.gaps.length).toBeGreaterThan(0);
});
