// Repairs for a tenant (#805): problems, requests, warnings, letters and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("tenant repairs: problems, requests, warnings, letters, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openTenantRepairs(); });
  const d = page.locator("dialog.app-dialog .tenant-repairs");
  await d.locator('[data-tr="landlord"]').fill("Oak Street Rentals");
  await d.locator('[data-tr="landlord"]').press("Tab");
  await d.locator('[data-tr="state"]').selectOption("FL");
  const add = d.locator('[data-tr-add="problem"]');
  await add.locator('[name="room"]').fill("Bathroom");
  await add.locator('[name="what"]').fill("Ceiling leak and mold");
  await d.locator('[data-tr-go="problem"]').click();
  await expect(d.locator(".tr-list").first()).toContainText("Bathroom: Ceiling leak and mold");
  await expect(d.locator(".tr-warn")).toContainText("no written request yet");
  await expect(d.locator(".tr-warn")).toContainText("§ 83.60");
  const req = d.locator('[data-tr-add="request"]');
  await req.locator('[name="on"]').fill("2026-02-01");
  await req.locator('[name="how"]').selectOption("email");
  await d.locator('[data-tr-go="request"]').click();
  await expect(d.locator(".tr-item").first()).toContainText("fix by 2026-02-08");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-tr-letter="request"]').click();
  await expect(page.getByText('Drafted "Repair request to Oak Street Rentals"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) };
    const ok = await AgentTools.call("tenant_repairs", { add_problem: { what: "No heat", severity: "urgent" }, set: { noticeToVacateOn: "2026-02-15" }, letter: "inspection" }, ctx);
    const bad = await AgentTools.call("tenant_repairs", { add_problem: { what: "x", severity: "meh" } }, ctx);
    return { drafted: ok.result.drafted, warn: ok.result.warnings.join(" "), bad: JSON.stringify(bad) };
  });
  expect(r.drafted).toBe("Housing code inspection request");
  expect(r.warn).toMatch(/Retaliation may be a defense \(Fla\. Stat\. § 83\.64\)/);
  expect(r.bad).toMatch(/urgent, serious or minor/);
});
