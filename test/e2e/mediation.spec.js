// Mediation (#530): prep numbers → trial worth and offer gap → statement drafted → session logged
const { test, expect, openApp } = require("./helpers");

test("mediation prep, statement and session log", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jane Doe", defendant: "Acme LLC" };
    caseData.timeline = [{ date: "2026-03-01", event: "Acme kept the deposit" }];
    Settlement.addOffer(caseData, { date: "2026-11-01", from: "them", amount: "$3,000" });
    renderAll(); openMediation();
  });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".med") });
  for (const [n, v] of [["likely", "$10,000"], ["chance", "60"], ["costsToTrial", "$1,500"], ["walkAway", "$5,000"]]) {
    await dlg.locator(`[name=${n}]`).fill(v);
    await dlg.locator(`[name=${n}]`).dispatchEvent("change");
  }
  await expect(dlg.locator(".med-num", { hasText: "Trial worth" })).toContainText("$4,500.00");
  await expect(dlg.locator(".med-num", { hasText: "Their offer vs." })).toContainText("−$2,000.00");
  await page.screenshot({ path: info.outputPath("med.png") });
  await dlg.locator("[name=result]").selectOption("continued");
  await dlg.locator("[name=next]").fill("2027-01-10");
  await dlg.getByRole("button", { name: "Log the session" }).click();
  await expect(dlg.locator(".med-sessions li")).toContainText("Continued");
  await dlg.getByRole("button", { name: "Draft the mediation statement" }).click();
  await page.waitForFunction(() => caseData.drafts[0] && caseData.drafts[0].type === "mediation-statement");
  const html = await page.evaluate(() => caseData.drafts[0].html);
  expect(html).not.toContain("5,000");
  const r = await page.evaluate(async () => AgentTools.get("mediation_prep").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.numbers.trialValue).toBe(450000);
});

// Settlement conference (#754): the order's checklist, a late statement, authority to settle, the agent tool
test("settlement conference checklist", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData.drafts = []; renderAll(); openMediation(); });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".med") });
  await dlg.locator("[name=kind]").selectOption("conference");
  await expect(dlg.getByRole("button", { name: "Draft the settlement statement" })).toBeVisible();
  await dlg.locator("[name=statementDue]").fill("2020-01-02");
  await dlg.locator("[name=statementDue]").dispatchEvent("change");
  await expect(dlg.locator(".med-list li.is-late")).toContainText("past due");
  await dlg.locator("[name=authority]").check();
  await expect(dlg.locator(".med-list li.is-done", { hasText: "full authority to settle" })).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: false });
  const r = await page.evaluate(async () => AgentTools.get("mediation_prep").run({ orderNotes: "Five pages, exchanged" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.meeting.kind).toBe("conference");
  expect(r.result.checklist.done).toBe(2);
});
