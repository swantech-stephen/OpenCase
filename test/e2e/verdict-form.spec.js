// Verdict form builder (#695): switching to a special verdict with fault and punitive questions, the preview and
// warnings, the draft, and the agent's verdict_form tool.
const { test, expect, openApp } = require("./helpers");

test("verdict form builder: special verdict, fault, punitive, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => (caseData.counts || []).length > 0);
  await page.evaluate(() => { CaseBoard.addElement(caseData, caseData.counts[0].id, "Defendant entered Lot 1 without permission"); });

  page.evaluate(() => { openVerdictForm(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Verdict form" });
  const general = await dialog.locator(".vf-preview li").count();
  await dialog.locator('input[name="vf-kind"][value="special"]').check();
  await expect(dialog.locator(".vf-preview li", { hasText: "prove by a preponderance of the evidence that Defendant entered Lot 1" })).toBeVisible();
  await dialog.locator('[data-vf="fault"]').check();
  await dialog.locator('[data-vf="punitive"]').check();
  await expect(dialog.locator(".vf-preview li", { hasText: "percentage of fault" })).toBeVisible();
  await expect(dialog.locator(".vf-preview li", { hasText: "clear and convincing" })).toBeVisible();
  expect(await dialog.locator(".vf-preview li").count()).toBeGreaterThan(general);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the verdict form" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Verdict Form"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Verdict Form").html)).toContain("_______ %");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("verdict_form").run({ kind: "general", fault: false, punitive: false }, ctx);
  });
  expect(out.result.questions.every(q => q.answer !== "percent")).toBe(true);
});
