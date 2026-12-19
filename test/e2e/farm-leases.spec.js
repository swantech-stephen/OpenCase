// Farmland leases (#1098): lease, notice date, rent, receipt, notice draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("farm leases: notice deadline, rent, receipt, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); FarmLogs.addField(caseData, { name: "River 40", acres: 40 }); saveCaseState(); renderAll(); openFarmLeases(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Farmland leases" });
  await dialog.getByLabel("Other side").fill("Dale Moss");
  await dialog.getByRole("button", { name: "Add lease" }).click();
  await expect(dialog.locator(".fl-warn")).toContainText("the lease is oral");
  await dialog.getByLabel("River 40").check();
  await dialog.getByLabel("Rent per acre ($)").fill("250");
  await dialog.getByLabel("Rent per acre ($)").blur();
  await expect(dialog.locator(".fl-summary")).toContainText("Rent $10,000.00 a year");
  await dialog.getByLabel("Lease year starts (MM-DD)").fill("03-01");
  await dialog.getByLabel("Lease year starts (MM-DD)").blur();
  await expect(dialog.locator(".fl-warn")).toContainText("enter the notice rule");
  await dialog.getByLabel("or days before the year starts").fill("120");
  await dialog.getByLabel("or days before the year starts").blur();
  await expect(dialog.locator(".fl-summary")).toContainText("Last day for notice:");
  await dialog.getByLabel("The lease is written").check();
  await expect(dialog.locator(".fl-warn")).not.toContainText("the lease is oral");
  await dialog.getByLabel("Rent due on").fill("2000-03-01");
  await dialog.getByRole("button", { name: "Add rent due" }).click();
  await expect(dialog.locator(".fl-warn")).toContainText("$10,000.00 in rent is past due");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Mark paid" }).click();
  await expect(dialog.locator(".fl-warn")).not.toContainText("past due");
  await dialog.getByRole("button", { name: "Receipt" }).click();
  await expect(page.getByText('Drafted "Rent receipt: Dale Moss"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await dialog.getByRole("button", { name: "Draft: notice to end" }).click();
  await expect(page.getByText('Drafted "Notice to end farm lease: Dale Moss"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("farm_leases");
    const r = await T.run({ add_lease: { other: "Ann Ray", role: "landlord", yearStart: "03-01", noticeBy: "09-01", rent: 200, acres: 80 } }, ctx);
    return { added: r.result.added, yearly: r.result.analysis.yearly.FL2, bad: (await T.run({ add_lease: { other: "X", noticeBy: "Sept 1" } }, ctx)).error, kinds: DeadlineRules.list(caseData).filter(e => e.kind === "farm-lease").map(e => e.id).sort() };
  });
  expect(out.added).toBe("FL2");
  expect(out.yearly).toBe(1600000);
  expect(out.bad).toMatch(/MM-DD/);
  expect(out.kinds).toEqual(["fl-notice-FL1", "fl-notice-FL2"]);
});
