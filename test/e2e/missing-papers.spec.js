// Missing papers (#1228): the strip of periods per series, a gap marked not missing, how often set by hand, the request
// letter drafted, and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("missing papers: see the gaps, mark one not missing, draft the request", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.payStubs = { stubs: ["2026-01-09", "2026-01-23", "2026-02-06", "2026-03-09", "2026-03-20", "2026-04-03"].map((d, i) => ({ id: `S${i + 1}`, payDate: d, employer: "Hollow Mills", status: "read" })) };
    caseData.utilityBills = ["2026-01-05", "2026-02-05", "2026-04-02", "2026-04-29", "2026-06-05"].map((d, i) => ({ id: `UB${i + 1}`, cite: `Exhibit ${i + 1}`, fields: { provider: "Prairie Electric", service: "electric", statementDate: d } }));
    saveCaseState();
    openMissingPapers();
  });
  const dlg = page.locator("dialog.app-dialog", { hasText: "Missing papers" });
  const stubs = dlg.locator('[data-mp-series="paystub:pay-stubs-hollow-mills"]');
  const bills = dlg.locator('[data-mp-series="utility:bills-prairie-electric-electric"]');
  await expect(stubs.locator(".mp-cell")).toHaveCount(7);
  await expect(stubs.locator(".mp-gap")).toHaveCount(1);
  await expect(stubs.locator(".mp-late")).toHaveCount(1);
  await expect(stubs).toContainText("Worked out: Every two weeks");
  await expect(stubs.locator(".mp-gaps")).toHaveText(/Around Feb 20, 2026/);
  await expect(bills.locator(".mp-sum")).toContainText("1 missing");
  if (process.env.SHOT) await dlg.screenshot({ path: process.env.SHOT });

  // The May bill: none was issued
  await bills.getByRole("button", { name: "Not missing" }).click();
  await expect(bills.locator(".mp-sum")).toContainText("none missing");
  await expect(bills.locator(".mp-skip")).toHaveCount(1);
  await bills.getByRole("button", { name: "undo" }).click();
  await expect(bills.locator(".mp-gap")).toHaveCount(1);

  // Every week: more gaps
  await stubs.locator("[data-mp-cadence]").selectOption("weekly");
  await expect.poll(() => stubs.locator(".mp-gap").count()).toBeGreaterThan(1);
  await stubs.locator("[data-mp-cadence]").selectOption("");
  await expect(stubs.locator(".mp-gap")).toHaveCount(1);

  await stubs.getByRole("button", { name: "Ask for these" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Request for missing pay stubs: Hollow Mills"));
  const html = await page.evaluate(() => caseData.drafts.find(d => d.title === "Request for missing pay stubs: Hollow Mills").html);
  expect(html).toContain("Around Feb 20, 2026");

  const r = await page.evaluate(() => AgentTools.get("missing_papers").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.series.map(s => [s.label, s.missing])).toEqual([["Pay stubs: Hollow Mills", ["Around Feb 20, 2026"]], ["Bills: Prairie Electric, electric", ["May 2026"]]]);
});
