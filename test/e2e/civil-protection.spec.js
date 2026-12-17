// Protection from abuse or stalking (#715): hotlines, journal incidents, relief, dates, the drafted petition, and the
// protective_order_petition tool.
const { test, expect, openApp } = require("./helpers");

test("civil protection: incidents, relief, petition, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    delete caseData.civilProtection;
    caseData.caseInfo.jurisdiction = "GA";
    caseData.journal = [
      { id: "cj1", at: "2026-11-02T21:15", text: "Followed me home and shouted a threat.", where: "Elm St", who: ["Neighbor"], exhibits: [] },
      { id: "cj2", at: "2026-11-05T09:00", text: "Thirty calls before work.", where: "", who: [], exhibits: [] }
    ];
  });

  page.evaluate(() => { openCivilProtection(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Protection from abuse or stalking" });
  await expect(dialog.locator(".cp-safety")).toContainText("1-800-799-7233");
  await expect(dialog.locator(".cp-safety")).toContainText("33-HAVEN");
  await dialog.locator('[data-cp="kind"]').selectOption("stalking");
  await expect(dialog.locator(".cp-relief .cp-off")).toHaveCount(5);
  await dialog.locator('[data-cp="respondent"]').fill("Sam Roe");
  await dialog.locator('[data-cp="respondent"]').dispatchEvent("change");
  await dialog.locator('[data-cp-incident="cj1"]').check();
  await dialog.locator('[data-cp-incident="cj2"]').check();
  await dialog.locator('[data-cp-relief="noContact"]').check();
  await dialog.locator('[data-cp="filedOn"]').fill("2026-11-06");
  await dialog.locator('[data-cp="filedOn"]').dispatchEvent("change");
  await expect(dialog.locator(".cp-warn", { hasText: "by 2026-12-06" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the petition" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Petition for protective order"));
  const html = await page.evaluate(() => caseData.drafts.find(d => d.title === "Petition for protective order").html);
  expect(html).toContain("O.C.G.A. § 16-5-94");
  expect(html.indexOf("Followed me home")).toBeLessThan(html.indexOf("Thirty calls"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("protective_order_petition").run({ hearingOn: "2099-01-15" }, ctx);
    return { hearing: r.result.hearingOn, n: r.result.journal.length, hotline: r.result.resources.length, served: r.result.warnings.some(w => /must be served/.test(w)) };
  });
  expect(out).toEqual({ hearing: "2099-01-15", n: 2, hotline: 4, served: true });
});
