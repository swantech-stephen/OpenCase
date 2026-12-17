// Move the case (#670): defendants from the caption, where the case can be brought, the waiver warning, the draft,
// and the agent's check_venue tool.
const { test, expect, openApp } = require("./helpers");

test("venue: proper places, waiver warning and the motion", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "GA"; caseData.caseInfo.defendant = "John Roe; Acme LLC"; caseData.partyRole = "defendant"; });

  page.evaluate(() => { openVenue(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Move the case" });
  await expect(dialog.locator('[data-vn-def="1"][data-k="corporation"]')).toBeChecked();
  const fill = async (sel, v) => { await dialog.locator(sel).fill(v); await dialog.locator(sel).dispatchEvent("change"); };
  await fill('[data-vn="current"]', "Fulton County");
  await fill('[data-vn-def="0"][data-k="place"]', "Cobb County");
  await fill('[data-vn-def="1"][data-k="place"]', "DeKalb County");
  await expect(dialog.locator(".vn-bad")).toContainText("Fulton County");
  await expect(dialog.locator(".vn-proper li")).toHaveCount(2);
  await fill('[data-vn="respondedOn"]', "2026-03-01");
  await expect(dialog.locator(".vn-warn", { hasText: "usually waived" })).toBeVisible();
  await fill('[data-vn="respondedOn"]', "");
  await dialog.locator('input[name="vn-basis"][value="improper"]').check();
  await fill('[data-vn="proposed"]', "Cobb County");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the motion" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Motion to transfer venue"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion to transfer venue").html)).toContain("John Roe resides in Cobb County");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("check_venue").run({ current: "Cobb County" }, ctx);
  });
  expect(out.result.currentProper).toBe(true);
});
