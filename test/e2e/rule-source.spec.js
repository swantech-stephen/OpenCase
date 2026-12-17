// "Federal rules shown" note (#772): a Florida case sees the note in a dialog that knows only federal and Georgia
// rules; Georgia and federal cases don't.
const { test, expect, openApp } = require("./helpers");

test("a state case is told when the rules shown are the federal ones", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);

  for (const [j, shown] of [["FL", true], ["GA", false], ["US", false]]) {
    await page.evaluate(jur => { caseData.caseInfo.jurisdiction = jur; }, j);
    page.evaluate(() => { openMedicalExam(); });
    const dialog = page.locator("dialog.app-dialog", { hasText: "Medical exam" });
    await expect(dialog).toBeVisible();
    if (shown) {
      await expect(dialog.locator(".rule-source-note")).toContainText("federal rules");
      if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
    } else {
      await expect(dialog.locator(".rule-source-note")).toHaveCount(0);
    }
    await dialog.getByRole("button", { name: "Close" }).last().click();
    await expect(dialog).toHaveCount(0);
  }

  const note = await page.evaluate(async () => {
    caseData.caseInfo.jurisdiction = "FL";
    const out = await AgentTools.call("plan_medical_exam", {}, { caseData, run: { mode: "agent" }, claimEdit: () => true });
    return out.result && out.result.rulesNote;
  });
  expect(note).toContain("federal rules");
});
