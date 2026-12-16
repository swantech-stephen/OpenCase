// Discovery plan / Rule 26(f) report (#482): set the conference, dates count from it, a typed date wins, the
// report drafts, the conference is logged in correspondence, the dates go on the calendar; the agent tool.
const { test, expect, openApp } = require("./helpers");

test("discovery plan: dates from the conference, report, correspondence log, calendar and the agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openDiscoveryPlan(); });
  const dlg = page.locator(".app-dialog", { hasText: "Discovery plan (Rule 26(f))" }).last();
  await expect(dlg.locator(".dp-missing")).toContainText("the date the parties conferred");
  await dlg.locator('[data-f="conference"]').fill("2025-03-03");
  await dlg.locator('[data-f="conference"]').dispatchEvent("change");
  await expect(dlg.locator('[data-date="disclosures"]')).toHaveValue("2025-03-17");
  await expect(dlg.locator('[data-date="close"]')).toHaveValue("2025-09-03");
  await dlg.locator('[data-f="with"]').fill("Counsel for the wolf");
  await dlg.locator('[data-f="with"]').dispatchEvent("change");
  await expect(dlg.locator(".dp-missing")).toHaveCount(0);
  await dlg.locator('[data-date="close"]').fill("2025-12-01");
  await dlg.locator('[data-date="close"]').dispatchEvent("change");
  await expect(dlg.locator('[data-date="dispositive"]')).toHaveValue("2025-12-31");
  await expect(dlg.locator('[data-reset="close"]')).toBeVisible();
  if (process.env.DP_SHOT) await dlg.screenshot({ path: process.env.DP_SHOT });

  await dlg.locator("[data-log]").click();
  await expect(dlg.locator("[data-log]")).toHaveText("Update the conference in correspondence");
  await dlg.locator("[data-cal]").click();
  const st = await page.evaluate(() => ({
    corr: caseData.correspondence.filter(e => e.topic === "Rule 26(f) discovery conference").length,
    cal: caseData.clerkCalendarEvents.filter(e => e.sourceDocName === "Scheduling order").length
  }));
  expect(st).toEqual({ corr: 1, cal: 6 });

  await dlg.locator("[data-draft]").click();
  await page.keyboard.press("Escape");
  const d = await page.evaluate(() => ({ title: caseData.drafts[0].title, html: caseData.drafts[0].html }));
  expect(d.title).toBe("Rule 26(f) Report and Proposed Discovery Plan");
  expect(d.html).toContain("Counsel for the wolf");
  expect(d.html).toContain("Rule 26(f)(3)(C)");

  const out = await page.evaluate(() => AgentTools.get("discovery_plan").run({ months: 8 }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(out.result.conference).toBe("2025-03-03");
  expect(out.result.dates.find(x => /completed/.test(x.what)).date).toBe("2025-12-01");
  expect(out.result.missing).toEqual([]);
});
