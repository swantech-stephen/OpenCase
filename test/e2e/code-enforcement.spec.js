// Code enforcement notice (#949): the notice, violations, fines, an after photo as an exhibit, drafts, agent tool.
const { test, expect, openApp } = require("./helpers");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

test("code enforcement: notice, violations, fines, photo, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openCodeEnforcement(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Code enforcement notice" });
  await dialog.getByLabel("Case number").fill("CE-26-104");
  await dialog.getByLabel("Case number").blur();
  await dialog.getByLabel("Fix by").fill("2020-01-31");
  await dialog.getByLabel("Fine per day ($)").fill("25");
  await dialog.getByLabel("Fine per day ($)").blur();
  await dialog.getByLabel("New violation", { exact: true }).fill("Tall grass");
  await dialog.getByLabel("New violation code section").fill("Sec. 12-3");
  await dialog.getByRole("button", { name: "Add violation" }).click();
  await dialog.getByLabel("New violation", { exact: true }).fill("Shed");
  await dialog.getByRole("button", { name: "Add violation" }).click();
  await expect(dialog.locator(".cde-entry")).toHaveCount(2);
  await expect(dialog.locator(".cde-info")).toContainText("2 to fix");
  await expect(dialog.locator(".cde-info")).toContainText("and running");
  await expect(dialog.locator(".cde-warn")).toContainText("Fines of $25.00 a day since 2020-02-01");
  await dialog.locator(".cde-entry").nth(1).getByLabel("Status").selectOption("disputed");
  await dialog.getByLabel("Why it isn't a violation").fill("Permit 2025-044");
  await dialog.getByLabel("Why it isn't a violation").blur();
  await dialog.locator(".cde-entry").first().getByLabel("Status").selectOption("fixed");
  await dialog.getByLabel("After photos for Tall grass").setInputFiles({ name: "grass-after.png", mimeType: "image/png", buffer: PNG });
  await expect(dialog.locator(".cde-entry").first().locator(".cde-photos")).not.toContainText("After: none");
  const linked = await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.codeViolation?.id === "V1" && x.codeViolation.which === "after").length);
  expect(linked).toBe(1);
  await expect(dialog.locator(".cde-info")).toContainText("0 to fix · 1 fixed · 1 disputed");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: compliance letter" }).click();
  await expect(page.getByText('Drafted "Notice of compliance: CE-26-104"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("code_enforcement");
    const r = await T.run({ set: { appealBy: "2099-01-01" }, add_items: [{ what: "Junk vehicle", status: "open" }], draft: "extension", extension: { until: "2099-02-01", reason: "parts on order" } }, ctx);
    return { n: r.result.record.items.length, drafted: r.result.drafted, bad: (await T.run({ add_items: [{ what: "x", status: "maybe" }] }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "code-enforcement").map(e => e.id).sort() };
  });
  expect(out).toEqual({ n: 3, drafted: "Request for more time: CE-26-104", bad: "status is one of open, fixed, disputed.", deadlines: ["cde-appeal", "cde-fix"] });
});
