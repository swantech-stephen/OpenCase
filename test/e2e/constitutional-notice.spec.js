// Challenging a law (#699): a draft that attacks a statute is found, used, the notice is drafted with service on the
// attorney general, and the agent's constitutional_notice tool puts the 60-day window on Deadlines.
const { test, expect, openApp } = require("./helpers");

test("constitutional notice: detect, draft, deadline, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    delete caseData.constitutionalNotice;
    caseData.caseInfo.jurisdiction = "US";
    createDraft("motion", "Brief on the ordinance", "<p>The facts are simple.</p><p>O.C.G.A. &sect; 4-8-21 is unconstitutional as applied to Plaintiff.</p>");
    document.querySelector("#pleadingModal")?.close();
  });

  page.evaluate(() => { openConstitutionalNotice(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Challenging a law" });
  await expect(dialog.locator(".cn-found li", { hasText: "Brief on the ordinance" })).toBeVisible();
  await dialog.getByRole("button", { name: "Use this" }).click();
  await expect(dialog.locator('[data-cn="statute"]')).toHaveValue("O.C.G.A. § 4-8-21");
  await dialog.locator('[data-cn="challenge"]').selectOption("applied");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the notice" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Notice of constitutional question"));
  const html = await page.evaluate(() => caseData.drafts.find(d => d.title === "Notice of constitutional question").html);
  expect(html).toContain("questions the constitutionality of O.C.G.A. § 4-8-21");
  expect(html).toContain("CERTIFICATE OF SERVICE ON THE ATTORNEY GENERAL");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("constitutional_notice").run({ filedOn: "2027-01-04" }, ctx);
    return { r, due: DeadlineRules.list(caseData, { now: "2027-01-05" }).find(e => e.id === "constitutional-intervene")?.due };
  });
  expect(out.r.result.challenge).toBe("applied");
  expect(out.r.result.found.length).toBeGreaterThan(0);
  expect(out.due).toBe("2027-03-05");
});
