// Medical bills (#794): a bill, pasted itemized lines with flags, the assistance window, letters, the agent tool
const { test, expect, openApp } = require("./helpers");

test("medical bills: itemized lines, flags, windows and letters", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openMedicalBills(); });
  const dialog = page.locator("dialog.app-dialog");
  await dialog.getByLabel("New bill from").fill("Mercy General Hospital");
  await dialog.getByLabel("Date of service", { exact: true }).first().fill("2026-03-01");
  await dialog.getByRole("button", { name: "Add bill" }).click();
  await expect(dialog.getByRole("heading", { name: "Mercy General Hospital" })).toBeVisible();
  await dialog.getByLabel("Discharged").fill("2026-03-03");
  await dialog.getByLabel("Nonprofit hospital").check();
  await dialog.getByLabel("First bill after discharge").fill("2099-04-01");
  await expect(dialog.locator(".mb-status")).toContainText("assistance application until 2099-11-27");
  await dialog.getByLabel(/Paste lines/).fill("03/01/2026\t85025\tCBC with differential\t$48.00\n03/01/2026\t85025\tCBC with differential\t$48.00\n03/05/2026\t99238\tDischarge day management\t$210.00");
  await dialog.getByRole("button", { name: "Add lines" }).click();
  await expect(dialog.locator(".mb-lines tbody tr")).toHaveCount(3);
  await expect(dialog.locator(".mb-lines tr.is-flagged")).toHaveCount(2);
  await expect(dialog.locator(".mb-warn")).toContainText("ask for an itemized bill");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: billing dispute" }).click();
  await expect(page.getByText('Drafted "Billing dispute: Mercy General Hospital"')).toBeVisible();

  const r = await page.evaluate(async () => {
    const ctx = { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) };
    const a = await AgentTools.call("medical_bills", { bill: { provider: "Valley Imaging", selfPay: true, estimate: "500", charged: "1,200", firstBillOn: "2099-01-10" } }, ctx);
    const bad = await AgentTools.call("medical_bills", { billId: "B9", lines: "x" }, ctx);
    const b2 = MedicalBills.find(caseData, "B2");
    return { nsa: MedicalBills.status(b2).nsa, bad: JSON.stringify(bad), kinds: DeadlineRules.list(caseData, { now: new Date("2099-02-01T12:00:00Z") }).map(e => e.kind) };
  });
  expect(r.nsa.eligible).toBe(true);
  expect(r.bad).toMatch(/No bill B9/);
  expect(r.kinds).toContain("medical-dispute");
});
