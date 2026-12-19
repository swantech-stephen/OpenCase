// Loans and debts (#1126): add a loan, edit it, pay, lender report, deadlines, summary, overview, agent tool.
const { test, expect, openApp } = require("./helpers");

test("loans: add, edit, pay, report, deadlines, summary, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    MatterType.set(caseData, "farm");
    saveCaseState(); renderAll(); openLoans();
  });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Loans and debts" });
  await dialog.getByLabel("Loan kind").selectOption("operating");
  await dialog.getByLabel("Lender", { exact: true }).fill("Farm Credit");
  await dialog.getByRole("button", { name: "Add loan" }).click();
  const ed = dialog.locator(".ln-editor");
  await ed.getByLabel("Balance ($)").fill("120000");
  await ed.getByLabel("Balance ($)").press("Tab");
  await ed.getByLabel("Rate (%)").fill("7.5");
  await ed.getByLabel("Rate (%)").press("Tab");
  await ed.getByLabel("Payment ($)").fill("2500");
  await ed.getByLabel("Payment ($)").press("Tab");
  await ed.getByLabel("Next payment due").fill("2027-01-10");
  await ed.getByLabel("Next payment due").press("Tab");
  await expect(ed.locator(".ln-left")).toContainText(/About \d+ payments left/);
  await ed.getByLabel("Report the lender asks for").fill("Yearly financial statement");
  await ed.getByLabel("Report due").fill("2027-02-01");
  await ed.getByRole("button", { name: "Add report" }).click();
  await expect(ed.locator(".ln-list")).toContainText("Yearly financial statement");
  await expect(dialog.locator(".ln-summary")).toContainText("$120,000.00 owed · about $2,500.00 a month");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await ed.getByRole("button", { name: "Paid", exact: true }).click();
  await expect(page.getByText("Next payment 2027-02-10.")).toBeVisible();
  const ids = await page.evaluate(() => DeadlineRules.list(caseData).filter(d => d.kind === "loans").map(d => d.id));
  expect(ids).toEqual(expect.arrayContaining(["ln-pay-LN1", "ln-rep-LN1R1"]));
  await dialog.getByRole("button", { name: "Print summary" }).click();
  await expect(page.getByText('Drafted "Loans and what is owed"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("loans");
    const add = await T.run({ action: "add", fields: { kind: "mortgage", lender: "Home Bank", number: "99887766", balance: 200000 } }, ctx);
    const bad = await T.run({ action: "paid", id: "LN9" }, ctx);
    return { n: add.result.loans.length, num: add.result.loans[1].number, bad: bad.error, area: RecordsOverview.overview(caseData).find(a => a.id === "loans").count, binder: EmergencyBinder.html(caseData) };
  });
  expect(out.n).toBe(2);
  expect(out.num).toBe("…7766");
  expect(out.bad).toContain("No loan");
  expect(out.area).toBe(2);
  expect(out.binder).toContain("Loans and what is owed");
  expect(out.binder).not.toContain("99887766");
});
