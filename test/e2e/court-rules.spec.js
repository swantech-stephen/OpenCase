// Court rules (#529): rules read from a local rules document → added → the editor's check flags a long draft
const { test, expect, openApp } = require("./helpers");

test("local rules → rules added → draft checked", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jane Doe", defendant: "Acme LLC" };
    CaseDocs.add(caseData, { name: "Local Rules.pdf", pages: [{ rawText: "LR 7.1 Briefs. Motions shall not exceed two (2) pages. All papers shall be double-spaced in Times New Roman." }] }, "exhibit");
    const para = "word ".repeat(150).trim();
    createDraft("motion", "Motion to Compel", `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.6;"><p>MOTION TO COMPEL</p>${Array.from({ length: 12 }, () => `<p>${para}</p>`).join("")}<p>Respectfully submitted,</p></div>`);
    renderAll(); openCourtRules();
  });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".cr") });
  await dlg.getByRole("button", { name: "Find rules in it" }).click();
  await expect(dlg.locator(".cr-sugg li")).toHaveCount(3);
  for (let i = 0; i < 3; i++) await dlg.locator(".cr-accept").first().click();
  await expect(dlg.locator(".cr-list li")).toHaveCount(3);
  await page.screenshot({ path: info.outputPath("cr-rules.png") });
  await dlg.getByRole("button", { name: "Close" }).click();
  const r = await page.evaluate(() => checkDraftCourtRules(caseData.drafts[0].id));
  expect(r.failed).toBe(2);
  await page.evaluate(() => { activeDraftId = caseData.drafts[0].id; showDraftCourtRules(); });
  const chk = page.locator("dialog.app-dialog", { hasText: "counted from the title" });
  await expect(chk.locator(".cr-bad")).toHaveCount(2);
  await expect(chk.locator(".cr-ok")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("cr-check.png") });
  const t = await page.evaluate(async () => AgentTools.get("check_court_rules").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(t.result.failed).toBe(2);
});
