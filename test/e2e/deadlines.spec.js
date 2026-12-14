// Rules-aware deadlines (issue #273): served papers start a clock under the court's rules, mail adds days, and a
// banner warns ahead of time
const { test, expect, openApp } = require("./helpers");

test("deadlines: the complaint and their discovery start clocks, mail adds days, and the banner warns ahead", async ({ page }) => {
  await openApp(page);
  // Today is fixed so the counts are stable
  await page.evaluate(() => {
    const today = new Date();
    const iso = d => d.toISOString().slice(0, 10);
    const minus = n => iso(new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - n * 86400000));
    caseData.partyRole = "Defendant";
    caseData.caseInfo.jurisdiction = "US";
    caseData.caseInfo.complaintServedOn = "";
    caseData.interrogatories = [{ id: "i1", text: "State your name.", servedBy: "PLAINTIFF", servedOn: minus(28), status: "Pending", response: "" }];
    renderAll();
  });
  // Served 28 days ago: 30 days, due in about 2 days → the banner warns
  const banner = page.locator("#deadlineBanner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("Our response to 1 of their interrogatories");
  await expect(page.locator("#deadlinesList")).toContainText("Fed. R. Civ. P. 33");

  await banner.getByRole("button", { name: "Deadlines" }).click();
  const dialog = page.locator("dialog[open]");
  await expect(dialog).toContainText("30 days to respond (Fed. R. Civ. P. 33)");
  // Served by mail: 3 more days under Rule 6(d)
  await dialog.locator("select[data-method]").selectOption("mail");
  await expect(dialog).toContainText("Plus 3 days because it was served by mail (Fed. R. Civ. P. 6(d))");
  expect(await page.evaluate(() => caseData.interrogatories[0].serviceMethod)).toBe("mail");

  // The complaint was served 10 days ago: 21 days to answer under Rule 12(a)
  const tenAgo = await page.evaluate(() => { const t = new Date(); t.setDate(t.getDate() - 10); return t.toISOString().slice(0, 10); });
  await dialog.locator("[data-complaint-served]").fill(tenAgo);
  await dialog.locator("[data-complaint-served]").dispatchEvent("change");
  await expect(dialog).toContainText("Our answer to the complaint");
  await expect(dialog).toContainText("21 days to respond (Fed. R. Civ. P. 12(a)(1)(A)(i))");
  await dialog.locator("[data-answer-filed]").check();
  expect(await page.evaluate(() => caseData.caseInfo.answerFiled)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.locator("#deadlinesList")).not.toContainText("Our answer to the complaint");
});

test("deadlines: the agent lists them and records service from a certificate", async ({ page }) => {
  await openApp(page);
  const out = await page.evaluate(async () => {
    caseData.partyRole = "Defendant";
    caseData.caseInfo.jurisdiction = "GA";
    caseData.documentRequests = [{ id: "r1", text: "All contracts.", servedBy: "PLAINTIFF", status: "Pending", response: "" }];
    const ctx = { claimEdit() {}, fail: e => ({ error: e }), inPool: false };
    const set = await AgentTools.get("set_service").run({ kind: "documentRequests", numbers: [1], servedOn: "2026-03-02", method: "mail" }, ctx);
    const list = await AgentTools.get("list_deadlines").run({}, ctx);
    return { set: set.result, list: list.result };
  });
  expect(out.set.changed).toBe(2);
  expect(out.list[0].rule).toContain("O.C.G.A. § 9-11-34");
  expect(out.list[0].rule).toContain("O.C.G.A. § 9-11-6(e)");
  expect(out.list[0].due).toBe("2026-04-06");
});
