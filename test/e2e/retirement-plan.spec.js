// Retirement plan claim (#1034): plan, pay periods with missing deposits, denial and appeal window, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("retirement plan: missing deposits, appeal window, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openRetirementPlan(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Retirement plan claim" });
  const field = k => dialog.locator(`[data-rpl-field="${k}"]`).first();
  const decided = await page.evaluate(() => new Date(Date.now() - 50 * 86400000).toISOString().slice(0, 10));
  await field("employer").fill("Acme");
  await field("employer").press("Tab");
  await field("plan").fill("Acme 401(k)");
  await field("plan").press("Tab");
  await dialog.locator("#rplPeriod").fill("2026-03");
  await dialog.getByLabel("Withheld", { exact: true }).fill("200");
  await dialog.getByLabel("Deposited", { exact: true }).fill("50");
  await dialog.getByLabel("Deposited", { exact: true }).press("Enter");
  await expect(dialog.locator(".rpl-list")).toContainText("P1 2026-03 $150.00 not deposited");
  await expect(dialog.locator(".rpl-warn")).toContainText("$150.00 withheld from pay wasn't deposited (P1)");
  await field("kind").selectOption("pension");
  await field("decision").selectOption("denied");
  await field("decidedOn").fill(decided);
  await field("decidedOn").press("Tab");
  await expect(dialog.locator(".rpl-total").last()).toContainText("Appeal by");
  await expect(dialog.locator(".rpl-total").last()).toContainText("soon");
  await expect(dialog.locator(".rpl-warn")).toContainText("which plan terms");
  await dialog.getByLabel("Retirement plan documents").setInputFiles({ name: "stub.txt", mimeType: "text/plain", buffer: Buffer.from("pay stub") });
  await expect(dialog.locator(".rpl-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.retirementPlan).length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: appeal" }).click();
  await expect(page.getByText("Drafted \"Retirement plan appeal\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("retirement_plan");
    const r = await T.run({ set: { requestedOn: "2026-01-02" }, update_period: { id: "P1", deposited: "200" }, draft: "documents" }, ctx);
    return { missing: r.result.analysis.missing, drafted: r.result.drafted, bad: (await T.run({ add_period: { period: "March" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "retirement-plan").map(e => e.id).sort() };
  });
  expect(out).toEqual({ missing: 0, drafted: "Request for plan documents", bad: expect.stringMatching(/YYYY-MM/), deadlines: ["rpl-appeal", "rpl-documents"] });
});
