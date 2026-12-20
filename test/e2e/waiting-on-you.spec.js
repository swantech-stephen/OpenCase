// Waiting on you (#1242): one list from every place that needs the person, a toolbar count, Open goes to the place, agent tool.
const { test, expect, openApp } = require("./helpers");

test("waiting on you: groups in order, count, open a place, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const today = new Date(); const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const inDays = n => iso(new Date(today.getTime() + n * 86400000));
    caseData.correspondence = [{ id: "C1", with: "Landlord", promised: "return the deposit", followUp: iso(today) }, { id: "C2", with: "Insurer", promised: "call back", followUp: inDays(3) }];
    caseData.docketWatch = { url: "", kind: "", entries: [{ number: 22, text: "ORDER setting a status conference", date: inDays(-1), reviewed: false }] };
    askUser({ text: "What day did you move out of the unit?", about: "the lease" });
    window.companionInboxLast = { items: [{ app: "scanner" }, { app: "testify" }], files: [] };
    window.fetchCompanionInbox = async () => window.companionInboxLast;
    saveCaseState(); renderAll();
  });
  const btn = page.locator("#waitingBtn");
  await expect(btn.locator(".wy-count")).toHaveText("5");
  await expect(btn.locator(".wy-count")).toHaveClass(/wy-urgent/);
  await btn.click();
  const dialog = page.locator("dialog.app-dialog", { hasText: "Waiting on you" });
  await expect(dialog.locator("h4")).toHaveText(["Deadlines 2", "New on the docket 1", "Questions for you 1", "From your phone 1"]);
  await expect(dialog.locator(".wy-line").first()).toHaveClass(/wy-urgent/);
  await expect(dialog.locator(".wy-line").first()).toContainText("due today");
  await expect(dialog).toContainText("2 things your phone sent");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.locator("[data-wy-group=questions] [data-wy-open]").click();
  await expect(page.locator("dialog.app-dialog", { hasText: "move out of the unit" })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  const out = await page.evaluate(async () => {
    const T = AgentTools.get("waiting_on_you");
    const r = await T.run({}, { caseData, claimEdit: () => null, fail: e => ({ error: e }) });
    return { edits: T.edits, text: r.result.text, total: r.result.total };
  });
  expect(out.edits).toBe(false);
  expect(out.text).toContain("Questions for you:\n- What day did you move out");
  expect(out.total).toBeGreaterThanOrEqual(4);
});
