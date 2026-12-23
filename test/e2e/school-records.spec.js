// School records (FERPA) (#1042): requests, late request, disputes, refusal, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("school records: late request, refused correction, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openSchoolRecords(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "School records (FERPA)" });
  const field = k => dialog.locator(`[data-fer-field="${k}"]`);
  const asked = await page.evaluate(() => new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10));
  for (const [k, v] of [["student", "Sam"], ["school", "Lincoln Middle"]]) { await field(k).fill(v); await field(k).press("Tab"); }
  // Adding with no date asks for it in plain words, not the field name and format the agent is told
  await dialog.getByLabel("Records asked for").press("Enter");
  await expect(page.locator("#toastRegion")).toContainText("Enter the date: asked on.");
  await expect(page.locator("#toastRegion")).not.toContainText("YYYY");
  await dialog.locator("#ferAsked").fill(asked);
  await dialog.getByLabel("Records asked for").press("Enter");
  await expect(dialog.locator("h4").first()).toContainText("1 past 45 days");
  await dialog.getByLabel("Record to correct").fill("Fight on 3/2");
  await dialog.getByLabel("Record to correct").press("Enter");
  await expect(dialog.locator(".fer-list").nth(1)).toContainText("D1");
  await dialog.locator('[data-fer-ans="D1"]').selectOption("refused");
  await expect(dialog.locator("h4").nth(1)).toContainText("refused without hearing");
  await dialog.locator('[data-fer-recv="R1"]').fill(asked); await dialog.locator('[data-fer-recv="R1"]').press("Tab");
  await expect(dialog.locator("h4").first()).not.toContainText("past 45 days");
  await dialog.getByLabel("School records documents").setInputFiles({ name: "file.txt", mimeType: "text/plain", buffer: Buffer.from("cumulative file") });
  await expect(dialog.locator(".fer-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.schoolRecords).length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: hearing request" }).click();
  await expect(page.getByText("Drafted \"Request for a FERPA hearing\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("school_records");
    const r = await T.run({ add_request: { askedOn: new Date().toISOString().slice(0, 10), what: "Emails" }, draft: "complaint" }, ctx);
    return { n: r.result.record.requests.length, drafted: r.result.drafted, bad: (await T.run({ update_dispute: { id: "D1", answer: "maybe" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "school-records").map(e => e.id) };
  });
  expect(out).toEqual({ n: 2, drafted: "FERPA complaint", bad: expect.stringMatching(/answer is one of/), deadlines: ["fer-R2"] });
});
