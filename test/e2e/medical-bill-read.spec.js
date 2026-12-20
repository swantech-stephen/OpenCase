// Read medical bills and EOBs (#1189): pages read into lines next to the page, fixed and confirmed, the bill matched
// to its EOB with checks, then added to Damages with the pages; the agent tool does the same
const { test, expect, openApp } = require("./helpers");

const BILL = "Mercy General Hospital\nItemized Statement\nAccount #: MG-55821\n03/01/2026 85025 CBC with differential 1 $48.00\n03/01/2026 71046 Chest x-ray 2 views $310.00\n03/01/2026 71046 Chest x-ray 2 views $310.00\n03/01/2026 0450 Emergency room level 4 $1,850.00\nAmount due $2,518.00";
const EOB = "ACME HEALTH PLAN\nExplanation of Benefits - THIS IS NOT A BILL\nProvider: Mercy General Hospital\nClaim number: 9988776\n03/01/2026 85025 CBC 48.00 22.00 17.60 4.40\n03/01/2026 71046 Chest x-ray 310.00 120.00 96.00 24.00\n03/01/2026 0450 ER visit 1,850.00 900.00 720.00 180.00";

test("read a bill and an EOB, fix a line, confirm, match and add to Damages", async ({ page }) => {
  await openApp(page);
  await page.evaluate(([b, e]) => {
    startEmptyCase();
    window.aiAvailable = false;
    CaseDocs.add(caseData, { name: "mercy-bill.pdf", pages: [{ rawText: b }] }, "exhibit");
    CaseDocs.add(caseData, { name: "eob.pdf", pages: [{ rawText: e }] }, "exhibit");
    CaseDocs.add(caseData, { name: "letter.pdf", pages: [{ rawText: "Dear neighbor, the fence is yours." }] }, "exhibit");
    reindexExhibits(); renderAll();
    openMedicalBills();
  }, [BILL, EOB]);
  const dlg = page.locator("dialog.app-dialog", { hasText: "Medical bills" });
  await dlg.getByRole("button", { name: "Read them" }).click();
  await expect(dlg.locator(".mbr-card")).toHaveCount(2);
  const bill = dlg.locator(".mbr-card", { hasText: "Exhibit 1, Pg 1" });
  await expect(bill.locator("[data-mbr-f=provider]")).toHaveValue("Mercy General Hospital");
  await expect(bill.locator(".mbr-lines tbody tr:not(.mbr-new)")).toHaveCount(4);
  await expect(bill.locator('[data-mbr-cell="3:description"]')).toHaveValue("Emergency room level 4");
  // Fix a line, and add one by hand
  await bill.locator('[data-mbr-cell="0:billed"]').fill("48.50");
  await bill.locator('[data-mbr-cell="0:billed"]').blur();
  await bill.locator('[data-mbr-cell="4:description"]').fill("Pharmacy");
  await bill.locator('[data-mbr-cell="4:description"]').blur();
  await expect(bill.locator(".mbr-lines tbody tr:not(.mbr-new)")).toHaveCount(5);
  await bill.locator('[data-mbr-cell="4:date"]').fill("2026-03-01");
  await bill.locator('[data-mbr-cell="4:billed"]').fill("12");
  await bill.locator('[data-mbr-cell="4:billed"]').blur();
  await bill.locator('[data-mbr-del-line="4"]').click();
  await expect(bill.locator(".mbr-lines tbody tr:not(.mbr-new)")).toHaveCount(4);
  if (process.env.SHOT) await dlg.screenshot({ path: process.env.SHOT });

  await bill.getByRole("button", { name: "Confirm" }).click();
  await dlg.locator(".mbr-card", { hasText: "Exhibit 2, Pg 1" }).getByRole("button", { name: "Confirm" }).click();
  await expect(dlg.locator(".mbr-done li")).toHaveCount(2);
  await expect(dlg.locator(".mbr-match tbody tr")).toHaveCount(4);
  await expect(dlg.locator(".mbr-match .mb-warn")).toContainText("appears twice on the bill");
  await expect(dlg.locator(".mbr-match .mb-warn")).toContainText("more than the patient share on the explanation of benefits ($208.40)");
  await expect(dlg.locator(".mbr-match")).toContainText("the bill says $48.50, the explanation of benefits says $48.00 was billed");
  if (process.env.SHOT2) await dlg.screenshot({ path: process.env.SHOT2 });
  await dlg.getByRole("button", { name: "Add to Damages" }).click();
  await expect(page.getByText("Added 4 lines to Damages.")).toBeVisible();
  const d = await page.evaluate(() => caseData.damages.lines.map(l => [l.amount, l.cite]));
  expect(d[0]).toEqual([440, "Exhibit 1, Pg 1; Exhibit 2, Pg 1"]);

  // Undo puts the reading back to check
  await dlg.locator(".mbr-done li", { hasText: "Exhibit 2" }).getByRole("button", { name: "Undo" }).click();
  await expect(dlg.locator(".mbr-card")).toHaveCount(1);

  // The agent's tool
  const r = await page.evaluate(async () => {
    const ctx = { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) };
    const t = AgentTools.get("read_medical_bills");
    const list = await t.run({ action: "list" }, ctx);
    const conf = await t.run({ action: "confirm", readingId: list.result.readings.find(x => !x.confirmed).id }, ctx);
    const m = await t.run({ action: "match", billId: conf.result.billId }, ctx);
    return { pages: list.result.pages, share: m.result.patientShare, checks: m.result.checks.length };
  });
  expect(r.pages).toEqual(["Exhibit 1, Pg 1", "Exhibit 2, Pg 1"]);
  expect(r.share).toBe(20840);
  expect(r.checks).toBeGreaterThan(1);
});
