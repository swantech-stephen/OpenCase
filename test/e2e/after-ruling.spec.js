// After a ruling: record a judgment, see the options with their time limits, add the errors, draft the motion.
const { test, expect, openApp } = require("./helpers");

test("record a ruling, see what to ask for and by when, and draft the motion", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.caseInfo.jurisdiction = "US";
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openAfterRuling(); });
  const dlg = page.locator(".after-ruling");
  await dlg.locator("[data-ar-title]").fill("Order granting summary judgment");
  await dlg.locator("[data-ar-add]").click();
  await expect(dlg.locator(".notice-error")).toContainText("date it was entered");
  const entered = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 3); return d.toISOString().slice(0, 10); });
  await dlg.locator("[data-ar-title]").fill("Final judgment");
  await dlg.locator("[data-ar-kind]").selectOption("judgment");
  await dlg.locator("[data-ar-entered]").fill(entered);
  await dlg.locator("[data-ar-summary]").fill("entered judgment for the Defendant on every count.");
  await dlg.locator("[data-ar-add]").click();
  await expect(dlg.locator(".ar-paths li")).toHaveCount(4);
  await expect(dlg.locator(".ar-paths li").first()).toContainText("25 days left");
  await dlg.locator("[data-ar-path][value=alter]").check();
  await dlg.locator("[data-ar-ground-type]").selectOption("overlooked");
  await dlg.locator("[data-ar-ground-text]").fill("The judgment says no one saw the wolf at the straw house. Exhibit 1 is a receipt signed that day by a witness.");
  await dlg.locator("[data-ar-ground-add]").click();
  await expect(dlg.locator(".ar-grounds ol li")).toHaveCount(1);
  await page.screenshot({ path: process.env.AR_SHOT || "test-results/after-ruling.png" });
  const deadline = await page.evaluate(() => DeadlineRules.list(caseData).find(d => d.kind === "ruling"));
  expect(deadline.rule).toBe("Fed. R. Civ. P. 59(e)");
  await dlg.locator("[data-ar-draft]").click();
  await page.evaluate(() => document.getElementById("pleadingModal")?.close());
  const d = await page.evaluate(() => caseData.drafts[0]);
  expect(d.title).toBe("Motion to Alter or Amend Judgment");
  expect(d.html).toContain("Fed. R. Civ. P. 59(e)");
  expect(d.html).toContain("overlooked a material fact");
  const r = await page.evaluate(() => AgentTools.get("after_ruling").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.rulings[0].options.length).toBe(4);
});
