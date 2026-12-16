// Rule 11 (#522): check a draft for unsupported facts before filing, and track a safe-harbor notice about their filing
const { test, expect, openApp } = require("./helpers");

test("Rule 11 check flags an uncited fact in the open draft", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    createDraft("motion", "Motion to Compel", `<p>On March 3, 2026, the defendant sent the plaintiff a text message. (Ex. 3.)</p>
      <p>The defendant never returned the deposit.</p><p>The plaintiff asks the Court to compel the responses.</p>`);
  });
  await page.locator("#pleadingModal").getByRole("button", { name: "Rule 11 check" }).click();
  const dlg = page.locator("dialog.app-dialog", { hasText: "Rule 11 check" });
  await expect(dlg.locator(".r11-items li")).toHaveCount(2);
  await expect(dlg).toContainText("never returned the deposit");
  await expect(dlg).not.toContainText("sent the plaintiff a text message");
  await page.screenshot({ path: info.outputPath("rule11-check.png") });
  const r = await page.evaluate(async () => AgentTools.get("rule_eleven_check").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.unsupported.length).toBe(2);
});

test("safe-harbor notice: serve the letter, calendar the date, draft the motion", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "US"; caseData.correspondence = []; renderAll(); openRule11Notices(); });
  const dlg = page.locator("dialog.app-dialog", { hasText: "Rule 11 and frivolous filings" });
  await dlg.locator("[name=filing]").fill("Defendant's Motion to Dismiss");
  await dlg.locator('[name=reason][value="facts"]').check();
  await dlg.getByRole("button", { name: "Add notice" }).click();
  await expect(dlg.locator(".r11-entry")).toHaveCount(1);
  await dlg.getByRole("button", { name: "Served today" }).click();
  await expect(dlg.locator(".r11-badge")).toContainText("safe harbor ends");
  await page.screenshot({ path: info.outputPath("rule11-notices.png") });
  const s = await page.evaluate(() => ({ corr: caseData.correspondence.length, cal: (caseData.clerkCalendarEvents || []).filter(e => e.rule11).length }));
  expect(s.corr).toBe(1);
  expect(s.cal).toBe(1);
  await dlg.getByRole("button", { name: "Draft the motion" }).click();
  await page.waitForFunction(() => caseData.drafts[0] && /Rule 11/.test(caseData.drafts[0].title));
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  const r = await page.evaluate(async () => AgentTools.get("rule_eleven_safe_harbor").run({ action: "withdrawn", id: "S1" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.ok).toBe(true);
});
