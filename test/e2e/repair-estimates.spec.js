// Repair estimates (#1203): read the shop's and the insurer's estimates from exhibits, see whether each adds up,
// compare them line by line, attach one to a vehicle repair visit, and the agent tool's compare.
const { test, expect, openApp } = require("./helpers");

const SHOP = `ABC Collision Center\nEstimate of Record\nEstimate Date: 10/02/2026\nLine  Oper  Description   Qty   Ext. Price\n1  Repl  Front Bumper Cover   1   $425.00\n2  Repl  Headlamp Assy LT   1   $310.00\nBody Labor 5.3 hrs @ $58.00/hr   $307.40\nPaint Labor 2.8 hrs @ $58.00/hr   $162.40\nPaint Supplies   $112.00\nSubtotal   $1,316.80\nTax   $49.50\nGrand Total   $1,366.30`;
const INS = `Insurer's estimate\nPrepared by: Pat Adjuster, Shield Mutual\nDate: 10/05/2026\nBumper cover, front   1   $380.00\nBody labor 4.0 hrs @ $52.00/hr   $208.00\nPaint labor 2.8 hrs @ $52.00/hr   $145.60\nTotal   $753.60`;

test("repair estimates: read two, check, compare, attach, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(([shop, ins]) => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.exhibits = [...(caseData.exhibits || []), { id: "SHOP", userDescription: "Shop estimate", pages: [{ rawText: shop }] }, { id: "INS", userDescription: "Insurer estimate", pages: [{ rawText: ins }] }];
    normalizeCaseData(); VehicleClaim.addVisit(caseData, { inOn: "2026-10-01", problem: "Front end damage" });
    window.aiAvailable = false; saveCaseState(); renderAll(); openRepairEstimates();
  }, [SHOP, INS]);
  const dialog = page.locator("dialog.app-dialog", { hasText: "Repair estimates" });
  await expect(dialog).toContainText("2 exhibit(s) look like estimates.");
  for (const name of ["Shop estimate", "Insurer estimate"]) {
    const v = await page.evaluate(n => String(CaseDocs.exhibits(caseData).findIndex(x => x.userDescription === n)), name);
    await dialog.locator("[data-re-ex]").selectOption(v);
    await dialog.getByRole("button", { name: "Read the estimate" }).click();
  }
  await expect(dialog.locator(".re-card")).toHaveCount(2);
  const shop = dialog.locator(".re-card", { hasText: "ABC Collision Center" }), ins = dialog.locator(".re-card", { hasText: "Pat Adjuster" });
  await expect(shop).toContainText("The lines add up to the total printed.");
  await expect(shop.locator(".re-total")).toContainText("$1,366.30");
  await expect(ins.locator(".re-problems")).toContainText("The lines come to $733.60, but the total printed is $753.60");

  await dialog.locator('[data-re-cmp="a"]').selectOption("RE2");
  await dialog.locator('[data-re-cmp="b"]').selectOption("RE1");
  const cmp = dialog.locator(".re-compare");
  await expect(cmp).toContainText("is $612.70 more than");
  await expect(cmp.locator(".re-only")).toHaveCount(2);
  await expect(cmp.locator(".re-only").first()).toContainText("Headlamp Assy LT only in the second");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await shop.locator("[data-re-target]").selectOption({ label: "Vehicle repair visit 2026-10-01: Front end damage" });
  await shop.getByRole("button", { name: "Attach" }).click();
  await expect(shop).toContainText("Attached to Vehicle repair visit 2026-10-01: Front end damage");
  const ids = await page.evaluate(() => [caseData.vehicleClaim.visits[0].exhibitIds, CaseDocs.exhibits(caseData).find(x => x.userDescription === "Shop estimate").id, CaseDocs.exhibits(caseData).find(x => x.userDescription === "Shop estimate").tags]);
  expect(ids[0]).toEqual([ids[1]]);
  expect(ids[2]).toContain("estimate");

  const r = await page.evaluate(async () => (await AgentTools.call("repair_estimates", { compare: ["RE2", "RE1"] }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(r.comparison.totalDifference).toBe("$612.70");
  expect(r.comparison.onlyInSecond).toEqual(["Repl Headlamp Assy LT $310.00", "Paint Supplies $112.00"]);
  expect(r.estimates.find(x => x.id === "RE1").attachedTo).toBe("Vehicle repair visit 2026-10-01: Front end damage");
});
