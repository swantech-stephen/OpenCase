// To check (#1215): read a pay stub and an estimate; their fields wait in To check, each shown next to its page with
// the words marked; one is marked right, one is fixed (the estimate's total changes), and both leave the list. The
// agent can list them but has no way to mark them.
const { test, expect, openApp } = require("./helpers");

const STUB = `Earnings Statement
Employer: Hollow Mills
Pay Period: 03/01/2026 - 03/14/2026
Pay Date: 03/20/2026
Regular   80.00   15.00   1,200.00
Overtime  4.00    22.50   90.00
Gross Pay  $1,290.00
Federal Income Tax 120.00
Net Pay  $1,021.40`;
const SHOP = `ABC Collision Center\nEstimate of Record\nEstimate Date: 10/02/2026\n1  Repl  Front Bumper Cover   1   $425.00\nBody Labor 5.3 hrs @ $58.00/hr   $307.40\nSubtotal   $732.40\nTax   $49.50\nGrand Total   $781.90`;

test("To check: fields from a pay stub and an estimate are checked next to the page", async ({ page }) => {
  await openApp(page);
  await page.evaluate(async ([stub, shop]) => {
    startEmptyCase();
    window.aiAvailable = false;
    CaseDocs.add(caseData, { name: "March pay stub.pdf", pages: [{ rawText: stub }] }, "exhibit");
    CaseDocs.add(caseData, { name: "Shop estimate.pdf", pages: [{ rawText: shop }] }, "exhibit");
    const [a, b] = CaseDocs.exhibits(caseData);
    await readPayStub(a, { useModel: false });
    await readRepairEstimate(b, { useModel: false });
    saveCaseState();
  }, [STUB, SHOP]);
  const counts = await page.evaluate(() => ToCheck.counts(caseData));
  expect(counts.toCheck).toBeGreaterThan(5);

  const agent = await page.evaluate(() => AgentTools.get("to_check").run({ limit: 50 }, {}));
  expect(agent.result.toCheck).toBe(counts.toCheck);
  expect(agent.result.items.some(x => x.field === "Gross pay" && x.value === "$1,290.00")).toBe(true);
  expect(await page.evaluate(() => AgentTools.get("to_check").edits)).toBe(false);

  page.evaluate(() => { openToCheck(); });
  const dlg = page.locator("dialog.app-dialog", { hasText: "To check" });
  await expect(dlg.locator(".tc-counts")).toContainText(`${counts.toCheck} to check`);
  // Amounts before the rest
  await expect(dlg.locator(".tc-row").first()).toContainText("amount");

  // Gross pay is right
  await dlg.getByRole("button", { name: "Check Gross pay: $1,290.00" }).click();
  await expect(dlg.locator(".tc-value")).toHaveText("$1,290.00");
  await expect(dlg.locator(".tc-text mark")).toHaveText("1,290.00");
  if (process.env.TC_SHOT) await page.screenshot({ path: process.env.TC_SHOT });
  await dlg.getByRole("button", { name: "Right", exact: true }).click();

  // The estimate's total is fixed
  await dlg.getByRole("button", { name: "← Back to the list" }).click();
  await dlg.getByRole("button", { name: "Check Total: $781.90" }).click();
  await expect(dlg.locator(".tc-text mark")).toHaveText("781.90");
  await dlg.getByRole("button", { name: "Fix it" }).click();
  await dlg.locator("[data-tc-value]").fill("791.90");
  await dlg.getByRole("button", { name: "Save the fix" }).click();

  const after = await page.evaluate(() => ({ left: ToCheck.pending(caseData).map(x => x.id), total: caseData.repairEstimates[0].total, checks: caseData.toCheck }));
  expect(after.left).not.toContain("paystub:S1:gross");
  expect(after.left).not.toContain("estimate:RE1:total");
  expect(after.left).toHaveLength(counts.toCheck - 2);
  expect(after.total).toBe(79190);
  expect(after.checks["paystub:S1:gross"].how).toBe("right");
  expect(after.checks["estimate:RE1:total"]).toMatchObject({ how: "fixed", was: 78190, value: 79190 });
  await dlg.getByRole("button", { name: "← Back to the list" }).click();
  await expect(dlg.locator(".tc-counts")).toContainText(`${counts.toCheck - 2} to check · `);
  await expect(dlg.locator(".tc-counts")).toContainText("2 checked");
  if (process.env.TC_SHOT2) await page.screenshot({ path: process.env.TC_SHOT2 });
});

test("To check: where the text reader and the model disagree comes first, with a button for each reading (#1237)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(async stub => {
    startEmptyCase();
    window.aiAvailable = true;
    // A small model that misreads gross pay as 1,920.00
    window.streamFetchJSON = async () => ({ employer: "Hollow Mills", periodStart: "2026-03-01", periodEnd: "2026-03-14", payDate: "2026-03-20", gross: "1,920.00", net: "1,021.40" });
    CaseDocs.add(caseData, { name: "March pay stub.pdf", pages: [{ rawText: stub }] }, "exhibit");
    await readPayStub(CaseDocs.exhibits(caseData)[0], { useModel: true });
    saveCaseState();
  }, STUB);
  const stub = await page.evaluate(() => caseData.payStubs.stubs[0]);
  expect(stub.gross).toBe(192000);
  expect(stub.alt).toEqual({ gross: 129000 });

  page.evaluate(() => { openToCheck(); });
  const dlg = page.locator("dialog.app-dialog", { hasText: "To check" });
  await expect(dlg.locator(".tc-counts")).toContainText("1 the readers disagree on");
  await expect(dlg.locator(".tc-row").first()).toContainText("Gross pay: $1,920.00 or $1,290.00?");
  await dlg.locator(".tc-row").first().getByRole("button", { name: /^Check/ }).click();
  await expect(dlg.locator(".tc-disagree")).toContainText("The page-text reader read $1,290.00");
  if (process.env.TC_SHOT) await page.screenshot({ path: process.env.TC_SHOT });
  await dlg.getByRole("button", { name: "It says $1,290.00" }).click();
  const after = await page.evaluate(() => ({ gross: caseData.payStubs.stubs[0].gross, check: caseData.toCheck["paystub:S1:gross"], n: ToCheck.counts(caseData) }));
  expect(after.gross).toBe(129000);
  expect(after.check.how).toBe("fixed");
  expect(after.n.disagree).toBe(0);
});
