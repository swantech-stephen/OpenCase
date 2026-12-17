// Judgment as a matter of law (#734): a suggested ground from the proof chart, raising it in court, the script,
// the renewal deadline after the verdict, both drafts, and the judgment_as_matter_of_law tool.
const { test, expect, openApp } = require("./helpers");

test("judgment as a matter of law: suggestion, raised, script, renewal, drafts, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    delete caseData.matterOfLaw;
    caseData.partyRole = "defendant";
    caseData.caseInfo.jurisdiction = "US";
    caseData.counts = [{ id: "c-jm", title: "Negligence" }];
    caseData.board = undefined;
    CaseBoard.addElement(caseData, "c-jm", "the plaintiff was damaged");
  });

  page.evaluate(() => { openMatterOfLaw(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Judgment as a matter of law" });
  await expect(dialog.locator(".jm-sug li")).toContainText("no legally sufficient evidence that the plaintiff was damaged");
  await dialog.locator("[data-jm-use]").first().click();
  const g = dialog.locator("[data-jm-ground]").first();
  await g.locator('[data-jm-g="why"]').fill("No medical bills or testimony about any injury.");
  await g.locator('[data-jm-g="why"]').dispatchEvent("change");
  await g.locator('[data-jm-g="raisedOn"]').fill("2099-03-01");
  await g.locator('[data-jm-g="raisedOn"]').dispatchEvent("change");
  await expect(dialog.locator(".jm-script")).toContainText("No medical bills or testimony about any injury.");
  await dialog.locator('[data-jm="judgmentOn"]').fill("2099-03-10");
  await dialog.locator('[data-jm="judgmentOn"]').dispatchEvent("change");
  await expect(dialog.locator(".jm-due")).toContainText("2099-04-07");
  await expect(dialog.locator(".jm-due")).toContainText("1 of 1 grounds can be renewed");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the renewed motion" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Renewed motion for judgment as a matter of law"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Renewed motion for judgment as a matter of law").html)).toContain("raised on 2099-03-01");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("judgment_as_matter_of_law").run({ addGrounds: [{ text: "No evidence of notice" }], draft: "first" }, ctx);
    return { n: r.result.grounds.length, renewable: r.result.renewable, drafted: r.result.drafted.title };
  });
  expect(out).toEqual({ n: 2, renewable: ["G1"], drafted: "Motion for judgment as a matter of law" });
});
