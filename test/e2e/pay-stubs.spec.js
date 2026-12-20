// Read pay stubs (#1182): find a stub in the case, read it, fix and confirm it, the weeks next to the hours worked,
// filling Unpaid wages, and the agent tool.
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

test("pay stubs: read, check, confirm, compare with hours, fill unpaid wages", async ({ page }) => {
  await openApp(page);
  await page.evaluate(stub => {
    CaseDocs.add(caseData, { name: "March pay stub.pdf", pages: [{ rawText: stub }] }, "exhibit");
    CaseDocs.add(caseData, { name: "Lease.pdf", pages: [{ rawText: "This lease is made between the landlord and tenant." }] }, "exhibit");
    WageClaim.addWeek(caseData, { weekOf: "2026-03-01", hours: 52, paid: "0" });
    WageClaim.addWeek(caseData, { weekOf: "2026-03-08", hours: 41, paid: "0" });
    saveCaseState();
  }, STUB);

  page.evaluate(() => { openPayStubs(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Read pay stubs" });
  await expect(dialog.locator(".ps-card")).toHaveCount(1);
  await expect(dialog.locator(".ps-card")).toContainText("not read yet");
  await dialog.locator("[data-ps-read-all]").click();
  await expect(dialog.locator('[data-ps-field="gross"]')).toHaveValue("1290.00");
  await expect(dialog.locator('[data-ps-field="periodStart"]')).toHaveValue("2026-03-01");
  // Fix a number by hand, then confirm
  await dialog.locator('[data-ps-field="net"]').fill("1021.45");
  await dialog.locator('[data-ps-field="net"]').dispatchEvent("change");
  await page.waitForFunction(() => caseData.payStubs.stubs[0].net === 102145 && caseData.payStubs.stubs[0].readBy === "person");
  await dialog.locator("[data-ps-confirm]").click();
  await expect(dialog.locator(".ps-card.is-confirmed")).toHaveCount(1);
  const rows = dialog.locator(".ps-table tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("10 more worked");
  await expect(rows.nth(0)).toHaveClass(/is-short/);
  await expect(rows.nth(1)).toContainText("1 fewer worked");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await dialog.locator("[data-ps-apply]").click();
  await page.waitForFunction(() => caseData.wageClaim.weeks.every(w => w.paid === 64500 && w.rate === 1500));
  expect(await page.evaluate(() => caseData.wageClaim.weeks.map(w => w.hours))).toEqual([52, 41]);
  await dialog.getByRole("button", { name: "Close" }).click();

  // Unpaid wages links here
  page.evaluate(() => { openWageClaim(); });
  const wc = page.locator("dialog.app-dialog", { hasText: "Unpaid wages and overtime" });
  await wc.locator("[data-wc-stubs]").click();
  await expect(page.locator("dialog.app-dialog", { hasText: "Read pay stubs" }).locator(".ps-card")).toHaveCount(1);
  await page.locator("dialog.app-dialog", { hasText: "Read pay stubs" }).getByRole("button", { name: "Close" }).click();

  // The agent tool
  const out = await page.evaluate(async () => (await AgentTools.call("pay_stubs", { action: "compare" }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(out.weeksWorkedMoreThanPaid).toEqual([{ weekOf: "2026-03-01", worked: 52, onStubs: 42, more: 10 }]);
  const list = await page.evaluate(async () => (await AgentTools.call("pay_stubs", { action: "list" }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(list.stubs[0].line).toContain("confirmed");
  expect(list.unread).toEqual([]);
});
