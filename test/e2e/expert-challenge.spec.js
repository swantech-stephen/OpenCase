// Challenge their expert (#728): pick their expert, mark weak factors with cites, limit to an opinion, draft the
// motion and order, and the challenge_expert tool.
const { test, expect, openApp } = require("./helpers");

test("challenge their expert: factors, cites, limit, drafts, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    delete caseData.expertChallenges;
    caseData.caseInfo.jurisdiction = "GA";
    Experts.save(caseData, { name: "Dr. Quinn Example", side: "theirs", field: "biomechanics", report: "u1", opinions: "The fall caused the injury.\nThe stairs met code.", reliedOn: "Site photos" });
  });

  page.evaluate(() => { openExpertChallenge(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Challenge their expert" });
  await dialog.getByRole("button", { name: "Challenge this expert" }).click();
  await expect(dialog.locator(".ec-head")).toContainText("Dr. Quinn Example");
  await expect(dialog).toContainText("They relied on: Site photos");
  await dialog.locator('[data-ec="relief"]').selectOption("limit");
  await dialog.locator('[data-ec-op]').first().check();
  const f = dialog.locator('[data-ec-factor="application"]');
  await f.locator('[data-ec-f="answer"]').selectOption("weak");
  await f.locator('[data-ec-f="note"]').fill("Never ruled out the wet floor.");
  await f.locator('[data-ec-f="note"]').dispatchEvent("change");
  await f.locator('[data-ec-f="cite"]').fill("Dep. 45:3-12");
  await f.locator('[data-ec-f="cite"]').dispatchEvent("change");
  await dialog.locator('[data-ec-factor="peer"] [data-ec-f="answer"]').selectOption("ok");
  await expect(dialog.locator(".ec-score")).toHaveText("1 weak of 2 looked at");
  await expect(dialog.locator(".ec-warn")).toContainText("final pretrial conference");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the motion and order" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => /^Proposed order on motion to limit/.test(d.title)));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const html = await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion to limit the testimony of Dr. Quinn Example").html);
  expect(html).toContain("Never ruled out the wet floor. (Dep. 45:3-12)");
  expect(html).toContain("The fall caused the injury.");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("challenge_expert").run({ expertId: "X1", deadline: "2099-05-01", factors: [{ id: "facts", answer: "weak", note: "Never saw the stairs.", cite: "Report p. 2" }] }, ctx);
    return { id: r.result.current.id, weak: r.result.current.summary.weak, deadline: r.result.current.deadline };
  });
  expect(out).toEqual({ id: "EC1", weak: ["facts", "application"], deadline: "2099-05-01" });
});
