// Disability benefits through work (#1000): plan, denial, evidence, appeal stage, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("work disability: denial, appeal date, evidence, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openWorkDisability(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Disability benefits through work" });
  const fill = async (label, v) => { await dialog.getByLabel(label, { exact: true }).fill(v); await dialog.getByLabel(label, { exact: true }).blur(); };
  await fill("Plan or policy", "Acme LTD Plan");
  await fill("Insurer or administrator", "Big Insurer");
  await fill("Denial letter dated", "2099-10-01");
  await expect(dialog.locator(".wdc-total")).toContainText("appeal by 2100-03-30");
  await dialog.locator('select[data-wdc="reason"]').selectOption("review");
  await expect(dialog.locator(".wdc-warn")).toContainText("never examined you");
  await dialog.getByLabel("Evidence", { exact: true }).fill("Letter on work limits");
  await dialog.getByLabel("From", { exact: true }).fill("Dr. Lin");
  await dialog.getByLabel("Dated", { exact: true }).fill("2099-11-01");
  await dialog.locator('[data-wdc-act="evidence"]').click();
  await expect(dialog.locator(".wdc-list")).toContainText("not sent");
  await expect(dialog.locator(".wdc-warn")).toContainText("not yet sent to the plan: E1");
  await dialog.getByLabel("Disability plan documents").setInputFiles({ name: "denial.txt", mimeType: "text/plain", buffer: Buffer.from("We have denied your claim") });
  await expect(dialog.locator(".wdc-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.workDisability?.plan === "Acme LTD Plan").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Sent today" }).click();
  await expect(dialog.locator(".wdc-list")).toContainText("sent ");
  await dialog.getByRole("button", { name: "Draft: ask for the claim file" }).click();
  await expect(page.getByText("Drafted \"Claim file request: Acme LTD Plan\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("work_disability");
    const r = await T.run({ set: { appealedOn: "2100-03-01", extended: true }, add_evidence: { what: "Function test" }, draft: "appeal" }, ctx);
    return { stage: r.result.analysis.stage, due: r.result.analysis.decisionDue, drafted: r.result.drafted, bad: (await T.run({ set: { ssdi: "maybe" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "work-disability").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ stage: "appealed", due: "2100-05-30", drafted: "Disability appeal: Acme LTD Plan", bad: "ssdi is one of none, applied, approved, denied.", deadlines: [["wdc-decision", "2100-05-30"]] });
});
