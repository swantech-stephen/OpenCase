// Too vague to answer (#691): paragraphs, warnings, the motion, the answer deadline after the ruling, and the agent's
// more_definite_statement tool.
const { test, expect, openApp } = require("./helpers");

test("more definite statement: paragraphs, motion, deadline, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);

  page.evaluate(() => { openMoreDefinite(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Too vague to answer" });
  await expect(dialog.locator(".md-warn", { hasText: "List the paragraphs" })).toBeVisible();
  await dialog.locator('[data-md-new="para"]').fill("12");
  await dialog.locator('[data-md-new="problem"]').selectOption("who");
  await dialog.locator('[data-md-new="detail"]').fill("says only Defendants");
  await dialog.locator("[data-md-add]").click();
  await dialog.locator('[data-md-new="para"]').fill("30");
  await dialog.locator('[data-md-new="problem"]').selectOption("lumped");
  await dialog.locator("[data-md-add]").click();
  await expect(dialog.locator(".md-paras li")).toHaveCount(2);
  await expect(dialog.locator(".md-warn", { hasText: "shotgun pleading" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the motion" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Motion for a more definite statement"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion for a more definite statement").html)).toContain("Paragraph 30 incorporates every preceding paragraph");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    caseData.caseInfo.jurisdiction = "US";
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("more_definite_statement").run({ filedOn: "2027-01-02", ruling: "denied", ruledOn: "2027-02-01" }, ctx);
    return { r, due: DeadlineRules.list(caseData, { now: "2027-02-02" }).find(e => e.id === "more-definite-answer")?.due };
  });
  expect(out.r.result.paragraphs.length).toBe(2);
  expect(out.due).toBe("2027-02-15");
});
