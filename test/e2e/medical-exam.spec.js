// Medical and mental examinations (#659): add a requested exam, set its conditions, see what isn't settled,
// draft the stipulation and the report request, and the agent's plan_medical_exam tool.
const { test, expect, openApp } = require("./helpers");

test("medical exam: conditions, gaps and drafts", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "GA"; });

  page.evaluate(() => { openMedicalExam(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Medical exam" });
  await dialog.locator("[data-me-new]").fill("Plaintiff");
  await dialog.locator("[data-me-add]").click();
  const item = dialog.locator(".me-item").first();
  await expect(item).toContainText("ME1");
  await expect(item.locator(".me-missing").first()).toBeVisible();
  for (const [k, v] of [["examiner", "Dr. Example"], ["condition", "Back injury"], ["date", "2026-09-10"], ["place", "100 Main St"], ["hours", "2"]]) {
    await item.locator(`[data-me="${k}"]`).fill(v);
    await item.locator(`[data-me="${k}"]`).dispatchEvent("change");
  }
  await expect(dialog.locator(".me-item").first()).toContainText("Sep 10, 2026");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await dialog.locator(".me-item").first().getByRole("button", { name: "Draft stipulation" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Exam stipulation (Plaintiff)"));
  const stip = await page.evaluate(() => caseData.drafts.find(d => d.title === "Exam stipulation (Plaintiff)").html);
  expect(stip).toContain("9-11-35");
  expect(stip).toContain("Dr. Example");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const tool = AgentTools.get("plan_medical_exam");
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return tool.run({ exam: "ME1", status: "done", draft: "report" }, ctx);
  });
  expect(out.result.drafted.title).toContain("examiner's report");
  expect(await page.evaluate(() => MedicalExam.find(caseData, "ME1").reportRequestedOn)).toBeTruthy();
});
