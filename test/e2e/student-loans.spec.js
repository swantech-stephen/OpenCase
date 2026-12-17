// Student loans (#836): add loans, totals, the hearing window, options, a draft, and the agent tool
const { test, expect, openApp } = require("./helpers");

test("student loans: loans, totals, hearing window, drafts and agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openStudentLoans(); });
  const d = page.locator("dialog.app-dialog .student-loans");
  await expect(d).toBeVisible();
  await d.locator('[data-new="servicer"]').fill("Nelnet");
  await d.locator('[data-new="kind"]').selectOption("federal");
  await d.locator('[data-new="status"]').selectOption("default");
  await d.locator('[data-new="balance"]').fill("18000");
  await d.locator("[data-sln-add]").click();
  await expect(d.locator(".sln-loans")).toContainText("Nelnet");
  await expect(d.locator(".sln-total")).toContainText("$18,000.00");
  await expect(d.locator(".sln-warn")).toContainText("rehabilitation or consolidation");
  await d.locator('[data-sln-opt="rehab"]').check();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-sln-doc="summary"]').click();
  await expect(page.getByText('Drafted "Student loans: where things stand"')).toBeVisible();
  const r = await page.evaluate(() => AgentTools.call("student_loans", { set: { awgNoticeOn: "2026-12-10" }, add_loans: [{ servicer: "Lender B", kind: "private", balance: 5000 }], options: ["idr"], draft: "hearing" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.totals.private).toBe(500000);
  expect(r.result.dates.hearingBy).toBe("2027-01-09");
  expect(r.result.loans.options).toEqual(expect.arrayContaining(["rehab", "idr"]));
  expect(r.result.drafted).toBe("Request for a wage garnishment hearing");
});
