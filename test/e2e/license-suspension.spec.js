// Driver's license suspended (#988): notice, hearing window, steps, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("license suspension: notice, hearing window, usual steps, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openLicenseSuspension(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Driver's license suspended" });
  await dialog.getByLabel("State", { exact: true }).fill("Ohio");
  await dialog.getByLabel("State", { exact: true }).blur();
  await dialog.locator('select[data-dls="reasonKind"]').selectOption("dui");
  await dialog.getByLabel("Notice dated").fill("2099-03-01");
  await dialog.getByLabel("Notice dated").blur();
  await expect(dialog.locator(".dls-total").first()).toContainText("Ask for the hearing by 2099-03-11");
  await expect(dialog.locator(".dls-warn")).toContainText("separate from the criminal case");
  await dialog.getByRole("button", { name: "Add the usual steps" }).click();
  await expect(dialog.locator(".dls-list li")).toHaveCount(5);
  await dialog.locator('input[data-dls-step="S1"]').check();
  await expect(dialog.locator(".dls-warn")).toContainText("4 reinstatement steps left");
  await dialog.getByLabel("License suspension documents").setInputFiles({ name: "notice.txt", mimeType: "text/plain", buffer: Buffer.from("Administrative license suspension") });
  await expect(dialog.locator(".dls-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.licenseSuspension?.reasonKind === "dui").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: hearing request" }).click();
  await expect(page.getByText('Drafted "License suspension: hearing request"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("license_suspension");
    const r = await T.run({ set: { effectiveOn: "2099-04-01", lengthDays: 90, need: "Work" }, done_step: "S2", draft: "hardship" }, ctx);
    return { left: r.result.analysis.stepsLeft, drafted: r.result.drafted, bad: (await T.run({ set: { reasonKind: "speeding" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "license-suspension").map(e => [e.id, e.due]).sort() };
  });
  expect(out).toEqual({ left: 3, drafted: "Restricted license application", bad: "reasonKind is one of unpaid, insurance, points, dui, support, medical, other.", deadlines: [["dls-ends", "2099-06-30"], ["dls-hearing", "2099-03-11"]] });
});
