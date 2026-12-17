// Ask for a jury view (#761): fill in the place and why, logistics warning, draft the motion and the order
const { test, expect, openApp } = require("./helpers");

test("jury view motion and order", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData.drafts = []; caseData.juryView = {}; renderAll(); openJuryView(); });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".jury-view") });
  for (const [k, v] of [["place", "the shared fence line"], ["why", "The slope can't be judged from photos."]]) {
    await dlg.locator(`[data-jv="${k}"]`).fill(v);
    await dlg.locator(`[data-jv="${k}"]`).dispatchEvent("change");
  }
  await expect(dlg.locator(".jv-warn")).toContainText("Plan the logistics");
  await dlg.locator('[data-jv-log="transport"]').fill("Court van");
  await dlg.locator('[data-jv-log="transport"]').dispatchEvent("change");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dlg.getByRole("button", { name: "Draft the proposed order" }).click();
  await page.waitForFunction(() => caseData.drafts.some(d => d.type === "proposed-order"));
  const r = await page.evaluate(async () => AgentTools.get("jury_view").run({ draft: "motion" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.drafted).toBe("Motion for Jury View");
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion for Jury View").html)).toContain("Court van");
});
