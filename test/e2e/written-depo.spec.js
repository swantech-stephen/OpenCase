// Deposition by written questions (#671): a records custodian's questions, the cross date, the notice, the answers
// as a citable transcript, and the agent's written_deposition tool.
const { test, expect, openApp } = require("./helpers");

test("written deposition: questions, notice and transcript", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "US"; });

  page.evaluate(() => { openWrittenDepo(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Deposition by written questions" });
  await dialog.locator("[data-wd-new]").fill("Custodian of Records");
  await dialog.locator("[data-wd-new-custodian]").check();
  await dialog.locator("[data-wd-add]").click();
  const item = () => dialog.locator(".wd-item").first();
  for (const [k, v] of [["organization", "First Example Bank"], ["officer", "Pat Reporter, CCR"], ["servedOn", "2026-05-01"]]) {
    await item().locator(`[data-wd="${k}"]`).fill(v);
    await item().locator(`[data-wd="${k}"]`).dispatchEvent("change");
  }
  await item().getByRole("button", { name: "Suggest direct questions" }).click();
  await expect(item().locator('[data-wd="direct"]')).toHaveValue(/custodian of records for First Example Bank/);
  await expect(item().locator(".wd-dates")).toContainText("Cross by May 15, 2026");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await item().getByRole("button", { name: "Draft notice" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Notice of written deposition (Custodian of Records)"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const n = WrittenDepo.allQuestions(WrittenDepo.find(caseData, "WD1")).length;
    return AgentTools.get("written_deposition").run({ id: "WD1", answers: Array.from({ length: n }, (_, i) => `Answer ${i + 1}.`), answeredOn: "2026-06-10", transcript: true }, ctx);
  });
  expect(out.result.transcript).toBeTruthy();
  const hit = await page.evaluate(() => Depositions.search(caseData, "Answer 3").length);
  expect(hit).toBeGreaterThan(0);
});
