// Workplace safety (OSHA) (#1040): hazards, reports, retaliation deadline, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("workplace safety: hazards, unfixed, retaliation deadline, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openWorkplaceSafety(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Workplace safety (OSHA)" });
  const field = k => dialog.locator(`[data-osh-field="${k}"]`);
  const [told, fired] = await page.evaluate(() => [-20, -25].map(n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)));
  await field("employer").fill("Acme"); await field("employer").press("Tab");
  await dialog.getByLabel("The hazard").fill("Blocked fire exit");
  await dialog.getByLabel("The hazard").press("Enter");
  await expect(dialog.locator(".osh-list")).toContainText("H1");
  await field("toldEmployerOn").fill(told); await field("toldEmployerOn").press("Tab");
  await expect(dialog.locator("h4").first()).toContainText("not fixed");
  await field("adverse").fill("Fired"); await field("adverse").press("Tab");
  await field("adverseOn").fill(fired); await field("adverseOn").press("Tab");
  await expect(dialog.locator("h4").nth(2)).toContainText("file by");
  await dialog.locator('[data-osh-fix="H1"]').check();
  await expect(dialog.locator("h4").first()).not.toContainText("not fixed");
  await dialog.getByLabel("Workplace safety documents").setInputFiles({ name: "exit.txt", mimeType: "text/plain", buffer: Buffer.from("photo of exit") });
  await expect(dialog.locator(".osh-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.workplaceSafety).length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: OSHA complaint" }).click();
  await expect(page.getByText("Drafted \"OSHA safety complaint\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("workplace_safety");
    const before = DeadlineRules.list(caseData).filter(e => e.kind === "workplace-safety").map(e => e.id);
    const r = await T.run({ set: { retaliationFiledOn: new Date().toISOString().slice(0, 10) }, draft: "retaliation" }, ctx);
    return { before, by: r.result.analysis.retaliationBy, drafted: r.result.drafted, bad: (await T.run({ add_hazard: { what: "" } }, ctx)).error };
  });
  expect(out).toEqual({ before: ["osh-11c"], by: "", drafted: "OSHA retaliation complaint worksheet", bad: expect.stringMatching(/what the hazard is/) });
});
