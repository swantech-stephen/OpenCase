// Jury duty (#969): summons, postponement request with proof, court's answer, missed-summons notice, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("jury duty: summons, postponement, proof, answer, missed notice, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openJuryDuty(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Jury duty" });
  for (const [l, v] of [["Court", "County Court"], ["Juror number", "J-55"]]) { await dialog.getByLabel(l, { exact: true }).fill(v); await dialog.getByLabel(l, { exact: true }).blur(); }
  for (const [l, v] of [["Report on", "2099-01-11"], ["Reply by", "2099-01-04"]]) { await dialog.getByLabel(l).fill(v); await dialog.getByLabel(l).blur(); }
  await expect(dialog.locator(".jdy-on")).toContainText("Report on 2099-01-11");
  await dialog.getByLabel("Postpone to a later date").check();
  await dialog.getByLabel("Reason").selectOption("travel");
  await expect(dialog.locator(".jdy-plain")).toContainText("tickets");
  await dialog.getByLabel("Jury duty files").setInputFiles({ name: "flight.txt", mimeType: "text/plain", buffer: Buffer.from("Flight 2099-01-10") });
  await expect(dialog.locator(".jdy-proof")).toContainText("Added:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.juryDuty?.reason === "travel").length)).toBe(1);
  await dialog.getByLabel("Court's answer").selectOption("granted");
  await dialog.getByLabel("New report date").fill("2099-04-05");
  await dialog.getByLabel("New report date").blur();
  await expect(dialog.locator(".jdy-on")).toContainText("Report on 2099-04-05");
  await dialog.getByLabel("I missed my report date").check();
  await expect(dialog.getByLabel("Court date on the notice")).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: postponement request" }).click();
  await expect(page.getByText('Drafted "Jury duty postponement request"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("jury_duty");
    const r = await T.run({ set: { hearingOn: "2099-05-01" }, draft: "missed" }, ctx);
    return { on: r.result.reportOn, drafted: r.result.drafted, bad: (await T.run({ set: { request: "skip" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "jury-duty").map(e => e.id).sort() };
  });
  expect(out).toEqual({ on: "2099-04-05", drafted: "Response to missed jury duty notice", bad: "request is one of none, postpone, excuse.", deadlines: ["jdy-hearing", "jdy-report"] });
});
