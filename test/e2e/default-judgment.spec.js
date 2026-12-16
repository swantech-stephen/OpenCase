// Default path (#454): after the answer deadline passes with no answer, the steps to default,
// each with a draft, a date to mark it done, and an agent tool that reads the same status
const { test, expect, openApp } = require("./helpers");

test("walk the default steps when they never answered", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    Object.assign(caseData.caseInfo, { jurisdiction: "US", plaintiff: "Ann Lee", defendant: "Bob Ray", caseNumber: "25-cv-1",
      county: "Northern District of Georgia", counselName: "Pat Kim", counselBarNumber: "12345" });
    caseData.service = [{ id: "s1", kind: "complaint", direction: "by-us", party: "Bob Ray", method: "personal", on: "2025-03-10" }];
    saveCaseState();
    openDefaultJudgment();
  });
  const dlg = page.locator("dialog.app-dialog", { hasText: "Default: they didn't answer" });
  await expect(dlg.locator(".dj-missed")).toBeVisible();
  await expect(dlg.locator(".dj-steps > li")).toHaveCount(4);
  if (process.env.SHOT) await dlg.screenshot({ path: process.env.SHOT });

  // Mark the clerk's entry of default
  await dlg.locator('input[data-mark="entered"]').fill("2025-04-05");
  await dlg.locator('input[data-mark="entered"]').dispatchEvent("change");
  await page.waitForFunction(() => caseData.defaultPath?.entered === "2025-04-05");

  // The agent sees the same status
  const tool = await page.evaluate(() => AgentTools.get("default_judgment").run({}, { claimEdit() { return ""; } }));
  expect(tool.result.missed).toBe(true);
  expect(tool.result.answer_due).toBe("2025-03-31");

  // Draft the request for entry of default
  await dlg.locator('button[data-draft="request-for-entry-of-default"]').click();
  const form = page.locator("dialog.app-dialog").last();
  const create = form.getByRole("button", { name: /Create|Generate/ });
  if (await create.count()) await create.click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => /Entry of Default/i.test(d.title)));
  const html = await page.evaluate(() => caseData.drafts.find(d => /Entry of Default/i.test(d.title)).html);
  expect(html).toContain("Fed. R. Civ. P. 55(a)");
  expect(html).toContain("Bob Ray was served");

  // The answer arrived: the path closes
  await page.evaluate(() => { caseData.caseInfo.answerReceived = true; saveCaseState(); });
  expect(await page.evaluate(() => DefaultJudgment.status(caseData).closed)).toBe(true);
});
