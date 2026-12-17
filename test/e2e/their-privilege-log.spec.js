// Their privilege log (#615): paste a log, see each entry's flags, resolve one, draft the letter and log it sent.
const { test, expect, openApp } = require("./helpers");

const LOG = [
  "Log No.\tDate\tAuthor\tRecipients\tDoc Type\tDescription\tPrivilege Asserted",
  "PRIV-001\t03/04/2024\tJ. Hale, Esq.\tR. Mason\tEmail\tEmail providing legal advice regarding lease termination notice\tAttorney-Client",
  "PRIV-002\t1/15/2024\tR. Mason\tJ. Hale, Esq.; the insurance adjuster\tEmail\tEmail seeking legal advice\tAttorney-Client",
  "PRIV-003\t2024-05-01\t\t\tSpreadsheet\tMonthly rent ledger for unit 14\tWork Product"
].join("\n");

test("their privilege log: read, flag, resolve, letter and reply tracking", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData.caseInfo.plaintiff = "Avery Stone"; caseData.caseInfo.defendant = "Harbor Storage LLC"; saveCaseState(); });
  await page.locator(".menu-item", { hasText: "Their privilege log" }).evaluate(b => b.click());
  const box = page.locator("#theirPrivilegeLogBox");
  await box.locator("#tplText").fill(LOG);
  await box.getByRole("button", { name: "Read the log" }).click();
  await expect(box.locator("#tplStatus")).toHaveText("Read 3 entries.");
  await expect(box.locator(".tpl-entry")).toHaveCount(3);
  await expect(box.locator(".tpl-summary")).toContainText("3 entries; 2 flagged");
  await expect(box.locator('[data-tpl-entry="0"]')).not.toHaveClass(/is-flagged/);
  await expect(box.locator('[data-tpl-entry="1"] .tpl-flag').first()).toContainText("outside the lawyer-client relationship");
  await expect(box.locator('[data-tpl-entry="2"]')).toContainText("ordinary business record");

  // Their lawyer came in later than entry 2's date
  await box.locator("#tplCounsel").fill("2024-02-01");
  await box.locator("#tplCounsel").dispatchEvent("change");
  await expect(box.locator('[data-tpl-entry="1"]')).toContainText("before their lawyer was involved");
  if (process.env.SHOT) await page.locator(".app-dialog", { has: box }).screenshot({ path: process.env.SHOT });

  // Resolving entry 3 leaves one for the letter
  await box.locator('[data-tpl-resolve="2"]').check();
  await expect(box.locator(".tpl-summary")).toContainText("1 flagged");
  await page.getByRole("button", { name: "Draft a deficiency letter" }).click();
  await expect.poll(() => page.evaluate(() => (caseData.drafts || []).map(d => d.title))).toContain("Letter: Privilege Log Deficiencies");
  const html = await page.evaluate(() => caseData.drafts[0].html);
  expect(html).toContain("Entry PRIV-002");
  expect(html).not.toContain("Entry PRIV-003");
  expect(html).toContain("Avery Stone v. Harbor Storage LLC");

  // Logging it sent adds a correspondence entry with the reply date
  await page.evaluate(() => { openTheirPrivilegeLog(); });
  await page.getByRole("button", { name: "I sent the letter today" }).click();
  const corr = await page.evaluate(() => caseData.correspondence.map(c => [c.topic, !!c.followUp]));
  expect(corr).toContainEqual(["Privilege log deficiencies", true]);
});

test("the agent tools read a log from a case document and review it", async ({ page }) => {
  await openApp(page);
  await page.evaluate(log => {
    caseData.exhibits = [{ id: "Exhibit 7", name: "priv-log.pdf", pages: [{ rawText: log }] }];
    normalizeCaseData(); saveCaseState();
  }, LOG);
  // The chat passes a context with claimEdit and fail; a stand-in here
  const ctx = "({ claimEdit: () => null, fail: error => ({ result: { error } }) })";
  const read = await page.evaluate(async c => (await AgentTools.call("read_their_privilege_log", { document: "priv-log" }, eval(c))).result, ctx);
  expect(read).toEqual({ entries: 3, flagged: 2, usedAI: false });
  const r = await page.evaluate(async () => (await AgentTools.call("review_their_privilege_log", { flagged_only: true }, {})).result);
  const missing = await page.evaluate(async c => (await AgentTools.call("read_their_privilege_log", { document: "Exhibit 99" }, eval(c))).result, ctx);
  expect(missing.error).toContain("No document called Exhibit 99");
  expect(r.entries.map(e => e.entry)).toEqual(["PRIV-002", "PRIV-003"]);
});
