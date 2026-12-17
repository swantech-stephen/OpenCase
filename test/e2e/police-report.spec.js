// Police report (#971): the report, an error with proof as an exhibit, a request to the agency, drafts, agent tool.
const { test, expect, openApp } = require("./helpers");

test("police report: report, error with proof, request, drafts, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openPoliceReport(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Police report" });
  for (const [l, v] of [["Agency", "City PD"], ["Report number", "24-1001"], ["Officer", "Lee"]]) { await dialog.getByLabel(l, { exact: true }).fill(v); await dialog.getByLabel(l, { exact: true }).blur(); }
  await dialog.getByLabel("Type").selectOption("crash");
  await expect(dialog.locator(".plr-warn")).toContainText("Insurers rely");
  await dialog.getByLabel("What's wrong").selectOption("vehicle");
  await dialog.getByLabel("The report says").fill("Plate ABC123");
  await dialog.getByLabel("It should say").fill("Plate ABC128");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".plr-list").first()).toContainText("should say “Plate ABC128”");
  await dialog.getByLabel("Proof for E1").setInputFiles({ name: "registration.txt", mimeType: "text/plain", buffer: Buffer.from("Plate ABC128") });
  await expect(dialog.locator(".plr-list").first()).toContainText("Exhibit");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.policeReport?.error === "E1").length)).toBe(1);
  await dialog.getByLabel("Request").selectOption("correction");
  await dialog.getByLabel("Sent on").fill("2099-01-04");
  await dialog.getByRole("button", { name: "Log request" }).click();
  await expect(dialog.locator(".plr-list").nth(1)).toContainText("Correct the report · sent 2099-01-04");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: correction request" }).click();
  await expect(page.getByText('Drafted "Police report correction request: 24-1001"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("police_report");
    const r = await T.run({ add_error: { kind: "statement", should: "I told the officer the light was red" }, draft: "supplement" }, ctx);
    return { n: r.result.record.errors.length, drafted: r.result.drafted, bad: (await T.run({ set: { myRole: "judge" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "police-report").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ n: 2, drafted: "Supplemental statement: 24-1001", bad: "myRole is one of victim, driver, witness, accused.", deadlines: [["plr-follow-R1", "2099-01-18"]] });
});
