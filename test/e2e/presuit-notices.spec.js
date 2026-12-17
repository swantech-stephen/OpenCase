// Before you sue (#668): a city defendant suggests the ante litem notice; the dates, the draft, and the agent's tool.
const { test, expect, openApp } = require("./helpers");

test("presuit notices: suggestion, dates and the notice", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "GA"; caseData.caseInfo.defendant = "City of Example"; });

  page.evaluate(() => { openPresuitNotices(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Before you sue: notices and affidavits" });
  await expect(dialog.locator(".ps-sugg")).toContainText("Ante litem notice to a Georgia city");
  await dialog.locator("[data-ps-add='ga-city']").click();
  const item = () => dialog.locator(".ps-item").first();
  for (const [k, v] of [["incidentOn", "2026-02-28"], ["recipient", "Mayor and City Council"], ["amount", "12500"], ["place", "Main Street at 5th Avenue"]]) {
    await item().locator(`[data-ps="${k}"]`).fill(v);
    await item().locator(`[data-ps="${k}"]`).dispatchEvent("change");
  }
  await expect(item().locator(".ps-dates")).toContainText("Notice by Aug 28, 2026");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await item().getByRole("button", { name: "Draft the notice" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => /Ante litem notice/.test(d.title)));
  const html = await page.evaluate(() => caseData.drafts.find(d => /Ante litem notice/.test(d.title)).html);
  expect(html).toContain("$12,500.00");
  expect(html).toContain("36-33-5");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("presuit_notices").run({ id: "PN1", sentOn: "2026-03-10", receivedOn: "2026-03-12" }, ctx);
  });
  expect(out.result.suitFrom).toBe("2026-04-11");
});
