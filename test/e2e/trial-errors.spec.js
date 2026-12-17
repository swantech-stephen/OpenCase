// Gather the trial errors (#741): errors from the live trial log and judgment as a matter of law, pick one with why,
// send it to a motion for new trial, and the trial_errors tool.
const { test, expect, openApp } = require("./helpers");

test("trial errors: list, pick, send to a new trial motion, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    for (const k of ["trialErrors", "reconsideration", "matterOfLaw", "instructionObjections", "juryNotes", "offersOfProof"]) delete caseData[k];
    caseData.trialNotes = [{ id: "te-n1", kind: "objection", by: "us", ruling: "overruled", objection: "Hearsay", text: "Manager repeated a customer", day: "2099-03-01", at: "2099-03-01T10:00" }];
    MatterOfLaw.addGround(caseData, { text: "No evidence of damages", raisedOn: "2099-03-02" });
  });

  page.evaluate(() => { openTrialErrors(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Trial errors for a new trial or appeal" });
  await expect(dialog.locator(".te-sum")).toContainText("2 found · 2 look preserved · 0 picked");
  const row = dialog.locator('[data-te="evidence:note:te-n1"]');
  await expect(row).toContainText("Our Hearsay objection was overruled");
  await row.locator('[data-te-f="picked"]').check();
  await dialog.locator('[data-te="evidence:note:te-n1"] [data-te-f="why"]').fill("it was the only evidence of notice");
  await dialog.locator('[data-te="evidence:note:te-n1"] [data-te-f="why"]').dispatchEvent("change");
  await expect(dialog.locator(".te-sum")).toContainText("1 picked");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Send picked to a motion for new trial" }).click();
  await page.waitForFunction(() => (caseData.reconsideration?.motions || []).some(m => m.kind === "new-trial" && m.grounds.length === 1));
  expect(await page.evaluate(() => caseData.reconsideration.motions[0].grounds[0].text)).toContain("it was the only evidence of notice");
  await page.keyboard.press("Escape");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("trial_errors").run({ pick: [{ ref: "jmol:G1", why: "damages are an element" }], sendToNewTrial: true }, ctx);
    const bad = await AgentTools.get("trial_errors").run({ pick: [{ ref: "nope" }] }, ctx);
    return { sent: r.result.sent, grounds: caseData.reconsideration.motions[0].grounds.length, bad: bad.error };
  });
  expect(out).toEqual({ sent: { motionId: "RC1", added: 1 }, grounds: 2, bad: "No trial error nope." });
});
