// Federal court: removal or remand (#658): the diversity check, the 30-day dates, drafting a motion to remand,
// switching the case's court, and the agent's check_removal tool.
const { test, expect, openApp } = require("./helpers");

test("removal: check, remand motion and switching court", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "GA"; caseData.counts = [{ title: "Negligence", description: "Damages" }]; });

  page.evaluate(() => { openRemoval(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Federal court: removal or remand" });
  const set = async (k, v) => { await dialog.locator(`[data-rm="${k}"]`).fill(v); await dialog.locator(`[data-rm="${k}"]`).dispatchEvent("change"); };
  await set("servedOn", "2026-03-01");
  await set("plaintiffStates", "GA");
  await set("defendantStates", "GA, FL");
  await set("amount", "100000");
  await expect(dialog.locator(".rm-assess")).toContainText("Doesn't look removable");
  await expect(dialog.locator(".rm-assess")).toContainText("Mar 31, 2026");
  await set("removedOn", "2026-04-10");
  await dialog.locator('[data-rm="consented"]').selectOption("false");
  await expect(dialog.locator(".rm-ground")).toHaveCount(3);
  await expect(dialog.locator(".rm-remand")).toContainText("May 10, 2026");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.locator('[data-rm-ground="consent"]').uncheck();
  await dialog.getByRole("button", { name: "Draft motion to remand and order" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Proposed order (remand)"));
  const motion = await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion to remand").html);
  expect(motion).toContain("more than 30 days after service");
  expect(motion).not.toContain("Every properly joined");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  await dialog.locator("[data-rm-district]").fill("Northern District of Georgia");
  await dialog.getByRole("button", { name: "Case was removed: switch to federal court" }).click();
  expect(await page.evaluate(() => caseData.caseInfo.jurisdiction)).toBe("US");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("check_removal").run({ switchCourt: "state" }, ctx);
  });
  expect(out.result.switched).toBe("state");
  expect(await page.evaluate(() => caseData.caseInfo.jurisdiction)).toBe("GA");
});
