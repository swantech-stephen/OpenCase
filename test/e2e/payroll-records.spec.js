// Hours and pay records (#1100): worker, hours, pay period, flags, stub, printed record, agent tool.
const { test, expect, openApp } = require("./helpers");

test("payroll records: worker, hours, period, flags, record, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openPayrollRecords(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Hours and pay records" });
  await dialog.getByLabel("Worker name").fill("Sam Ortiz");
  await dialog.getByLabel("Worker hourly rate").fill("15");
  await dialog.getByRole("button", { name: "Add worker" }).click();
  await expect(dialog.locator(".pr-warn")).toContainText("note where the I-9 and W-4 are kept");
  for (const [d, h] of [["2000-03-06", "11"], ["2000-03-07", "11"], ["2000-03-08", "11"], ["2000-03-09", "11"]]) {
    await dialog.getByLabel("Day worked").fill(d);
    await dialog.getByLabel("Hours worked").fill(h);
    await dialog.getByRole("button", { name: "Add hours" }).click();
  }
  await expect(dialog.locator(".pr-summary")).toContainText("44 hours logged");
  await expect(dialog.locator(".pr-warn")).toContainText("44 hours in the week of 2000-03-05");
  await expect(dialog.locator(".pr-warn")).toContainText("4 days worked");
  await dialog.getByLabel("Period from").fill("2000-03-05");
  await dialog.getByLabel("Period to").fill("2000-03-11");
  await dialog.getByLabel("Gross pay").fill("600");
  await dialog.getByLabel("Deductions").fill("70");
  await dialog.getByRole("button", { name: "Add pay period" }).click();
  await expect(dialog.locator(".pr-warn")).toContainText("$600.00 gross for 44 hours at $15.00, $60.00 less than hours × rate");
  await expect(dialog.locator(".pr-warn")).not.toContainText("days worked");
  await dialog.getByLabel("Stub", { exact: true }).check();
  await expect(dialog.locator(".pr-warn")).not.toContainText("pay stub");
  await dialog.getByLabel("I-9 on file").check();
  await expect(dialog.locator(".pr-warn")).toContainText("note where the W-4 is kept");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Print this worker's record" }).click();
  await expect(page.getByText('Drafted "Hours and pay record: Sam Ortiz"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("payroll_records");
    const r = await T.run({ add_worker: { name: "Lee", rate: 20, i9: true, w4: true }, add_time: { on: "2000-04-03", hours: 8 } }, ctx);
    return { added: r.result.added, hours: r.result.analysis.W2.hours, bad: (await T.run({ add_time: { worker: "W1", on: "2000-04-03", hours: 30 } }, ctx)).error };
  });
  expect(out.added).toBe("W2");
  expect(out.hours).toBe(8);
  expect(out.bad).toMatch(/0 to 24/);
});
