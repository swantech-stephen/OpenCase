// Loan statements (#1213): read three monthly statements for a mortgage in Loans, see the month table and what doesn't
// follow, add the payments to Loans, and draft a notice of error from the months picked.
const { test, expect, openApp } = require("./helpers");

const st = (date, due, recv, p, i, e, principal, extra = "") => `Lakeside Home Loans\nMortgage Statement\nStatement Date: ${date}\nLoan Number: ****7731\nPayment Due Date: ${due}\nAmount Due: $1,450.00\nPayment Received On: ${recv}\nPayment Received: $1,450.00\nApplied to Principal: $${p}\nApplied to Interest: $${i}\nApplied to Escrow: $${e}\nPrincipal Balance: $${principal}\nEscrow Balance: $2,100.00\nMonthly Escrow Payment: $400.00\n${extra}`;
const DOCS = [["Jan statement", st("01/05/2027", "02/01/2027", "01/02/2027", "300.00", "750.00", "400.00", "180,000.00")],
  ["Feb statement", st("02/05/2027", "03/01/2027", "02/01/2027", "301.50", "748.50", "400.00", "179,698.50")],
  ["Mar statement", st("03/05/2027", "04/01/2027", "02/28/2027", "0.00", "747.00", "400.00", "179,698.50", "Unapplied Funds: $303.00\nLate Fee: $58.00")]];

test("loan statements: read three, month table, points, to Loans, notice of error", async ({ page }) => {
  await openApp(page);
  await page.evaluate(docs => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.exhibits = [...(caseData.exhibits || []), ...docs.map(([d, t]) => ({ id: "X", userDescription: d, pages: [{ rawText: t }] }))];
    normalizeCaseData(); Loans.add(caseData, { kind: "mortgage", lender: "Lakeside Home Loans" });
    window.aiAvailable = false; saveCaseState(); renderAll(); openLoanStatements();
  }, DOCS);
  const dialog = page.locator("dialog.app-dialog", { hasText: "Loan statements" });
  await expect(dialog.locator("[data-ls-loan]")).toHaveValue("LN1");
  await dialog.getByRole("button", { name: "Read all 3" }).click();
  await expect(dialog.locator(".ls-table tbody tr")).toHaveCount(3);
  await expect(dialog.locator(".ls-table tbody tr").first()).toContainText("2027-01-05");
  await expect(dialog.locator(".ls-flag")).toHaveCount(1);
  await expect(dialog.locator(".ls-points li")).toHaveCount(2);
  await expect(dialog.locator(".ls-points")).toContainText("only $1,147.00 was applied");
  await expect(dialog.locator(".ls-points")).toContainText("late fee of $58.00");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await dialog.getByRole("button", { name: "Add the payments to Loans" }).click();
  const loan = await page.evaluate(() => { const l = Loans.list(caseData)[0]; return [l.paid.length, l.balance, l.balanceAsOf]; });
  expect(loan).toEqual([3, 17969850, "2027-03-05"]);

  await dialog.locator(".ls-points input").nth(1).uncheck();
  await dialog.getByRole("button", { name: "Draft a notice of error about the months picked" }).click();
  const m = await page.evaluate(() => { const t = MortgageServicer.read(caseData); return [t.servicer, t.errors.length, t.errors[0].kind, t.letters.length, t.docs.length]; });
  expect(m).toEqual(["Lakeside Home Loans", 1, "applied", 1, 1]);
  const draft = await page.evaluate(() => JSON.stringify(caseData).includes("Notice of error L1: Lakeside Home Loans"));
  expect(draft).toBe(true);

  const r = await page.evaluate(async () => (await AgentTools.call("loan_statements", { loan_id: "LN1" }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(r.months).toHaveLength(3);
  expect(r.points.map(p => p.kind)).toEqual(["applied", "fees"]);
});
