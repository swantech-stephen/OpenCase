// Payments (issue #278): the money trail read from a bank statement and invoices in the exhibits, plus a bank CSV
// tied to its exhibit; flags; ticked lines go to Damages with their citations; the agent tools do the same
const { test, expect, openApp } = require("./helpers");

const STATEMENT = "FIRST LOCAL BANK Statement period March 1, 2026 - April 30, 2026\n03/02 ACME ROOFING PAYMENT TO -1,250.00 750.00\n03/04 ACME ROOFING PAYMENT TO -1,250.00 -500.00\n03/10 PAYROLL DEPOSIT 1,800.00 1,300.00\n04/12 CITY WATER BILL PAY -82.15 1,217.85";

test("find payments in exhibits, import a CSV, see the flags and add lines to Damages", async ({ page }) => {
  await openApp(page);
  await page.evaluate(s => {
    startEmptyCase();
    CaseDocs.add(caseData, { name: "statement.pdf", description: "Bank statement", pages: [{ rawText: s }] }, "exhibit");
    CaseDocs.add(caseData, { name: "invoices.pdf", description: "Invoices", pages: [{ rawText: "INVOICE\nAcme Roofing LLC\nDate: 02/27/2026\nTotal due: $1,250.00" }, { rawText: "INVOICE\nHilltop Gutters\nDate: 2026-04-01\nTotal: $400.00" }] }, "exhibit");
    CaseDocs.add(caseData, { name: "card.csv", description: "Card export", pages: [{ rawText: "" }] }, "exhibit");
    reindexExhibits(); renderAll();
    openPayments();
  }, STATEMENT);
  const dlg = page.locator(".app-dialog", { hasText: "Payments" });
  await dlg.getByRole("button", { name: "Find in exhibits" }).click();
  // The lines found wait for the person to check them
  await expect(dlg.locator(".pay-found tbody tr")).toHaveCount(6);
  await dlg.locator(".pay-found tbody tr", { hasText: "WATER" }).locator("[data-found]").uncheck();
  await dlg.getByRole("button", { name: "Add 5 picked" }).click();
  await expect(dlg.locator(".pay-note")).toHaveText("Added 5 lines.");
  await expect(dlg.locator(".pay-table tbody tr")).toHaveCount(5);
  await dlg.getByRole("button", { name: "Find in exhibits" }).click();
  await expect(dlg.locator(".pay-found tbody tr")).toHaveCount(1);
  await dlg.getByRole("button", { name: "Add 1 picked" }).click();
  await expect(dlg.locator(".pay-table tbody tr")).toHaveCount(6);
  await expect(dlg.locator(".pay-flags")).toContainText("Invoice for $400.00 (Exhibit 2, Pg 2) has no matching payment");
  await expect(dlg.locator(".pay-flags")).toContainText("Possible double payment");

  await dlg.locator("[data-pay-csv-exhibit]").selectOption("Exhibit 3");
  await dlg.locator("[data-pay-csv]").setInputFiles({ name: "card.csv", mimeType: "text/csv", buffer: Buffer.from('Date,Description,Debit,Credit\n03/15/2026,"Home Depot, shingles",45.10,\n') });
  await expect(dlg.locator(".pay-note")).toHaveText("Imported 1 line.");
  await expect(dlg.locator(".pay-table tbody tr")).toHaveCount(7);

  // Filters: words, direction, dates
  await dlg.locator('[data-filt="q"]').fill("acme");
  await expect(dlg.locator(".pay-table tbody tr")).toHaveCount(3);
  await dlg.locator('[data-filt="q"]').fill("");
  await dlg.locator('[data-filt="dir"]').selectOption("in");
  await expect(dlg.locator(".pay-table tbody tr")).toHaveCount(1);
  await dlg.locator('[data-filt="dir"]').selectOption("");
  await dlg.locator('[data-filt="from"]').fill("2026-04-01");
  await expect(dlg.locator(".pay-table tbody tr")).toHaveCount(2);
  await dlg.getByRole("button", { name: "Clear" }).click();
  await expect(dlg.locator(".pay-table tbody tr")).toHaveCount(7);

  const row = text => dlg.locator(".pay-table tbody tr", { hasText: text });
  await row("Home Depot").locator("[data-pay-check]").check();
  await row("03/02").or(row("2026-03-02")).first().locator("[data-pay-check]").check();
  await dlg.locator("[data-pay-category]").selectOption("Repair and replacement");
  if (process.env.PAY_SHOT) await dlg.screenshot({ path: process.env.PAY_SHOT });
  await dlg.getByRole("button", { name: "Add 2 to Damages" }).click();
  await expect(dlg.locator(".pay-note")).toHaveText("Added 2 lines to Damages ($1,295.10).");
  const lines = await page.evaluate(() => caseData.damages.lines.map(l => [l.category, l.amount, l.cite]).sort());
  expect(lines).toEqual([["Repair and replacement", 125000, "Exhibit 1, Pg 1"], ["Repair and replacement", 4510, "Exhibit 3"]]);
  await dlg.getByRole("button", { name: "Close" }).click();

  // The agent's tools
  await page.evaluate(() => { window.__ctx = { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }; });
  const found = await page.evaluate(() => AgentTools.get("find_payments").run({}, window.__ctx));
  expect(found.result.added).toBe(0);
  const list = await page.evaluate(() => AgentTools.get("list_payments").run({}, {}));
  expect(list.result.lines).toHaveLength(7);
  const water = list.result.lines.find(l => /WATER/.test(l.description));
  const added = await page.evaluate(id => AgentTools.get("add_payments_to_damages").run({ ids: [id], category: "Out-of-pocket" }, window.__ctx), water.id);
  expect(added.result.added[0]).toContain("$82.15 (Exhibit 1, Pg 1)");
});

test("each statement is checked against its own opening and closing balance (#1226)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    // The rent row is smudged ("95O.OO"), so the text reader misses it and the statement doesn't add up
    CaseDocs.add(caseData, { name: "march.pdf", pages: [{ rawText: "Statement period 03/01/2026 - 03/31/2026\nBeginning balance $1,250.00\n03/02 Payroll deposit Hollow Mills 1,021.40\n03/05 Rent payment Oak Street 95O.OO\n03/15 Electric bill 171.55\nEnding balance $1,149.85" }] }, "exhibit");
    CaseDocs.add(caseData, { name: "card.pdf", pages: [{ rawText: "Card statement 2026\nPrevious balance $300.00\n03/03 Grocery Mart 45.20\n03/10 Payment thank you (300.00)\nNew balance $45.20\nMinimum payment due $25.00" }] }, "exhibit");
    reindexExhibits(); renderAll();
    openPayments();
  });
  const dlg = page.locator(".app-dialog", { hasText: "Payments" });
  await dlg.getByRole("button", { name: "Find in exhibits" }).click();
  const checks = dlg.locator(".pay-found .pay-checks li");
  await expect(checks).toHaveCount(2);
  await expect(checks.nth(0)).toHaveClass(/pay-warn/);
  await expect(checks.nth(0)).toContainText("Exhibit 1 doesn't add up");
  await expect(checks.nth(0)).toContainText("off by $950.00");
  await expect(checks.nth(1)).toHaveClass(/pay-check-ok/);
  await expect(checks.nth(1)).toContainText("Exhibit 2 adds up: $300.00 owed, plus $45.20 charged, less $300.00 paid");
  if (process.env.SHOT) await dlg.screenshot({ path: process.env.SHOT });
  await dlg.getByRole("button", { name: /^Add \d+ picked$/ }).click();
  // The kept trail is checked too, until the missing row is added by hand
  await expect(dlg.locator(".pay-checks li").first()).toContainText("Exhibit 1 doesn't add up");
  await page.evaluate(() => { Payments.add(caseData, [{ date: "2026-03-05", description: "Rent payment Oak Street", amount: 95000, kind: "payment", cite: "Exhibit 1, Pg 1", source: "you" }]); });
  await dlg.getByRole("button", { name: "Find in exhibits" }).click();
  await expect(dlg.locator(".pay-found .pay-checks li").first()).toContainText("Exhibit 1 adds up");
  const r = await page.evaluate(async () => (await findPaymentsInExhibits()).checks.map(c => c.ok));
  expect(r).toEqual([true, true]);
});
