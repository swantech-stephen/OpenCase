// Getting out of a timeshare (#968): contract and fees, a sales promise with proof, a request to the resort, exit company, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("timeshare: contract, promise with proof, request, exit company, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openTimeshare(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Getting out of a timeshare" });
  for (const [l, v] of [["Resort or developer", "Sunny Shores"], ["Yearly fees ($)", "1450"], ["State", "FL"]]) {
    await dialog.getByLabel(l, { exact: true }).fill(v);
    await dialog.getByLabel(l, { exact: true }).blur();
  }
  await expect(dialog.locator(".tms-note")).toContainText("$14,500.00");
  await dialog.getByLabel("Signed on").fill("2020-03-01");
  await dialog.getByLabel("Signed on").blur();
  await expect(dialog.locator(".tms-flag")).toHaveCount(0);
  await dialog.getByLabel("What was said").fill("You can rent it out and it pays for itself");
  await dialog.getByLabel("Who said it").fill("Dana");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await dialog.getByLabel("Proof for P1").setInputFiles({ name: "brochure.txt", mimeType: "text/plain", buffer: Buffer.from("Rental income program") });
  await expect(dialog.locator(".tms-list").first()).toContainText("Exhibit");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.timeshare?.promise === "P1").length)).toBe(1);
  await dialog.getByLabel("Request").selectOption("deedback");
  await dialog.getByLabel("Sent on").fill("2099-01-05");
  await dialog.getByRole("button", { name: "Log request" }).click();
  await expect(dialog.locator(".tms-list").nth(1)).toContainText("sent 2099-01-05");
  await dialog.getByLabel("Company you paid").fill("Exit Now LLC");
  await dialog.getByLabel("Company you paid").blur();
  await expect(dialog.locator(".tms-warn")).toContainText("FTC");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: attorney general complaint" }).click();
  await expect(page.getByText('Drafted "Attorney general complaint: Sunny Shores"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("timeshare");
    const r = await T.run({ answer_request: { id: "R1", answer: "Not eligible" }, draft: "exit" }, ctx);
    return { answer: r.result.record.requests[0].answer, drafted: r.result.drafted, bad: (await T.run({ add_request: { what: "magic" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "timeshare").length };
  });
  expect(out).toEqual({ answer: "Not eligible", drafted: "Refund demand: Exit Now LLC", bad: "what is one of deedback, hardship, fees, records, other.", deadlines: 0 });
});
