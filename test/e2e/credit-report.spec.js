// Credit reports read (#1201): read two bureaus' reports from exhibits, see where they disagree, add an account as an
// item to dispute with the report's words, and the agent tool's read and compare. No full account number is kept.
const { test, expect, openApp } = require("./helpers");

const EXP = `Experian Personal Credit Report\nReport date: 11/02/2026\nAccounts\nCAPITAL ONE BANK USA NA\nAccount Number: 517805XXXXXX4321\nAccount Type: Credit card  Date Opened: 03/2018\nBalance: $1,250  Status: Open. Never late.\nPayment history: OK OK OK OK\nMIDLAND CREDIT MGMT\nAccount Number: 8841XXXX7788\nAccount Type: Collection  Date Opened: 06/2022\nBalance: $640  Status: Collection account\nInquiries\nACME MOTORS  08/14/2026`;
const TU = `TransUnion Credit Report\nDate of report: 2026-11-05\nAdverse Accounts\nCAPITAL ONE #517805******4321\nDate Opened: 03/15/2018  Balance: $3,980  Pay Status: >30 days late<\nPayment History: OK OK 30 60\nRegarding Inquiries\nACME MOTORS 08/14/2026`;

test("credit reports: read two, disagreements, add to dispute, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(([exp, tu]) => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.exhibits = [...(caseData.exhibits || []), { id: "EXP", userDescription: "Experian report", pages: [{ rawText: exp }] }, { id: "TU", userDescription: "TransUnion report", pages: [{ rawText: tu }] }];
    normalizeCaseData(); window.aiAvailable = false; saveCaseState(); renderAll(); openCreditDispute();
  }, [EXP, TU]);
  const dialog = page.locator("dialog.app-dialog", { hasText: "Credit report errors" });
  await dialog.getByRole("button", { name: "Read all 2 that look like credit reports" }).click();
  await expect(dialog.locator(".cr-report")).toHaveCount(2);
  await expect(dialog.locator(".cr-sum")).toContainText("1 account where the bureaus disagree");
  const tuRow = dialog.locator(".cr-report").filter({ has: page.locator("summary", { hasText: "TransUnion" }) }).locator(".cr-acct-card.has-diff");
  await expect(tuRow).toContainText("Balance differs: Experian: $1,250; TransUnion: $3,980");
  await expect(tuRow.locator("select")).toHaveValue("wrongLate");
  await expect(dialog.locator(".cr-report").filter({ has: page.locator("summary", { hasText: "Experian" }) })).toContainText("Not on TransUnion");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await tuRow.getByRole("button", { name: "Add as an item to dispute" }).click();
  await expect(dialog.locator(".cd-items li")).toHaveCount(1);
  await expect(dialog.locator(".cd-items li")).toContainText("CAPITAL ONE");
  await expect(dialog.locator(".cd-items li")).toContainText(/TransUnion report dated 2026-11-05, [^,]+, Pg 1: "Date Opened/);
  await expect(tuRow).toContainText("Added to the wrong items");
  const saved = await page.evaluate(() => JSON.stringify(caseData.creditReports));
  expect(saved).not.toContain("517805");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).find(x => x.userDescription === "TransUnion report").tags || [])).toContain("credit");

  const r = await page.evaluate(async () => (await AgentTools.call("credit_dispute", { compare: true }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(r.reports.length).toBe(2);
  expect(r.disagree.find(d => d.creditor.startsWith("CAPITAL")).diffs.length).toBe(3);
  const expId = await page.evaluate(() => CaseDocs.exhibits(caseData).find(x => x.userDescription === "Experian report").id);
  const r2 = await page.evaluate(async id => (await AgentTools.call("credit_dispute", { read: id }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result, expId);
  expect(r2.reads).toEqual([{ exhibit: expId, report: "CR1", bureau: "experian", accounts: 2 }]);
});
