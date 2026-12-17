// Split the trial into phases (#753): pick a preset, move a witness, give a reason, draft, and the separate_trials tool.
const { test, expect, openApp } = require("./helpers");

test("separate trials: preset, assign, reason, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    delete caseData.separateTrials;
    caseData.people = [{ id: "w1", name: "Ann Witness", role: "Witness" }, { id: "w2", name: "Dr. Bob Expert", role: "Expert" }];
  });

  page.evaluate(() => { openSeparateTrials(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Split the trial into phases" });
  await dialog.locator("[data-st-preset]").selectOption("liability-damages");
  await expect(dialog.locator(".st-phase")).toHaveCount(2);
  await expect(dialog.locator(".st-warn")).toContainText("2 witnesses are in more than one phase");
  await dialog.locator('[data-st="P1"] [data-st-toggle="witnesses"][value="w2"]').uncheck();
  await expect(dialog.locator(".st-warn")).toContainText("1 witness is in more than one phase");
  await dialog.locator('[data-st-reason="efficiency"]').fill("If there's no liability, the damages experts never testify.");
  await dialog.locator('[data-st-reason="efficiency"]').dispatchEvent("change");
  await expect(dialog.locator(".st-warn")).not.toContainText("Give at least one reason");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await page.evaluate(() => draftSeparateTrials());
  expect(await page.evaluate(() => JSON.stringify(caseData.drafts).includes("Separate trials will save time"))).toBe(true);
  await page.keyboard.press("Escape");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const t = AgentTools.get("separate_trials");
    const r = await t.run({ preset: "punitive", reasons: { prejudice: "Wealth evidence" } }, ctx);
    const bad = await t.run({ phases: [{ id: "P7", name: "x" }] }, ctx);
    return { phases: r.result.plan.phases.length, preset: r.result.plan.preset, bad: bad.error };
  });
  expect(out).toEqual({ phases: 2, preset: "punitive", bad: "No phase P7." });
});
