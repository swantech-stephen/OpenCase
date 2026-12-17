// Respond to their summary judgment fact by fact (#745): paste their statement, answer a fact, use suggested support,
// add an additional fact, draft the response, and the respond_summary_judgment tool.
const { test, expect, openApp } = require("./helpers");

test("respond to summary judgment: import, answer, support, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    delete caseData.msjResponse; delete caseData.sjDiscovery;
    caseData.timeline.push({ id: "rm-t1", date: "2099-01-05", text: "The manager saw the pigs escape through the broken fence #[Exhibit 1, Pg 1]" });
  });

  page.evaluate(() => { openRespondMsj(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Respond to their summary judgment" });
  await dialog.locator("[data-rm-paste]").fill("1. The fence was in good repair.\n2. Plaintiff owned the pigs.");
  await dialog.getByRole("button", { name: "Add these facts" }).click();
  await expect(dialog.locator(".rm-sum")).toContainText("2 facts · 0 admitted · 0 disputed · 2 open");
  await dialog.locator('[data-rm="F2"] [data-rm-f="answer"]').selectOption("admit");
  await expect(dialog.locator(".rm-sum")).toContainText("1 admitted");
  const f1 = dialog.locator('[data-rm="F1"]');
  await expect(f1.locator(".rm-sug")).toContainText("broken fence");
  await f1.locator("[data-rm-use]").first().click();
  await expect(dialog.locator(".rm-sum")).toContainText("1 disputed");
  await expect(dialog.locator('[data-rm="F1"] [data-rm-f="cites"]')).toHaveValue("Exhibit 1, Pg 1");
  await expect(dialog.locator('[data-rm="F1"] .rm-sug')).toHaveCount(0);
  await dialog.locator("[data-rm-new-text]").fill("The fence had been broken for a week");
  await dialog.locator("[data-rm-new-cites]").fill("Exhibit 1, Pg 1");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".rm-add[data-rm-a]")).toHaveCount(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the response" }).click();
  await page.waitForFunction(() => JSON.stringify(caseData).includes("RESPONSE TO STATEMENT OF UNDISPUTED MATERIAL FACTS"));
  await page.keyboard.press("Escape");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const t = AgentTools.get("respond_summary_judgment");
    const r = await t.run({ statement: "3. Plaintiff never repaired the fence.", answers: [{ no: 3, answer: "deny", reason: "He fixed it in May", cites: "Exhibit 1, Pg 1" }] }, ctx);
    const bad = await t.run({ answers: [{ no: 9, answer: "admit" }] }, ctx);
    if (!r.result) return r;
    return { total: r.result.counts.total, deny: r.result.counts.deny, added: r.result.imported.added, bad: bad.error };
  });
  expect(out).toEqual({ total: 3, deny: 2, added: 1, bad: "No fact 9 in their statement." });
});
