// Your health records (#947): add a request, the late warning, a fee over $6.50, add received records, drafts, agent tool.
const { test, expect, openApp } = require("./helpers");

test("health records: request, dates, fee, received records, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openHealthRecordsAccess(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Your health records" });
  await dialog.getByLabel("Who has the records").fill("Mercy Hospital");
  await dialog.getByLabel("Which records").fill("Complete chart and imaging");
  await dialog.getByRole("button", { name: "Add request" }).click();
  const entry = dialog.locator(".hra-entry").first();
  await expect(entry.locator(".hra-badge")).toHaveText("Not sent yet");
  await entry.getByLabel("Sent on").fill("2025-01-02");
  await expect(entry.locator(".hra-badge")).toHaveText("Late: due 2025-02-01");
  await expect(dialog.locator(".hra-warn")).toContainText("Mercy Hospital: no records by 2025-02-01");
  await dialog.locator(".hra-entry").first().getByLabel("Fee quoted ($)").fill("75");
  await dialog.locator(".hra-entry").first().getByLabel("Fee quoted ($)").blur();
  await expect(dialog.locator(".hra-fee")).toContainText("above the $6.50 flat fee");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.locator(".hra-files").setInputFiles({ name: "mercy-chart.txt", mimeType: "text/plain", buffer: Buffer.from("Progress notes 2024") });
  await expect(dialog.locator(".hra-entry").first().locator(".hra-badge")).toContainText("Received");
  const tagged = await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.healthRecordsRequest?.id === "H1").length);
  expect(tagged).toBe(1);
  await dialog.getByRole("button", { name: "Draft OCR complaint about Mercy Hospital" }).click();
  await expect(page.getByText('Drafted "HHS OCR complaint: Mercy Hospital"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("health_records_access");
    const r = await T.run({ add: [{ holder: "Acme Health Plan", kind: "plan", sentOn: "2025-03-01", format: "electronic" }], draft: { id: "H2", which: "followup" } }, ctx);
    return { n: r.result.requests.length, drafted: r.result.drafted, due: r.result.requests[1].status.due, bad: (await T.run({ add: [{ holder: "X", format: "fax" }] }, ctx)).error, deadline: DeadlineRules.list(caseData).some(e => e.id === "hra-due-H2") };
  });
  expect(out).toEqual({ n: 2, drafted: "Follow-up on my health records request: Acme Health Plan", due: "2025-03-31", bad: "format is one of electronic, paper, either.", deadline: true });
});
