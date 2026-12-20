// Read a collector's validation notice (#1212): pick the letter in Debt collector letters, see what was read with its
// quotes and whether the itemization adds up, add it with its printed dispute-by date, and the agent tool's read_notice.
const { test, expect, openApp } = require("./helpers");

const LETTER = `Summit Recovery Associates LLC\nDate: January 15, 2027\nSummit Recovery Associates LLC is a debt collector. We are trying to collect a debt that you owe to Northfield Bank.\nYou had a Visa credit card from Northfield Bank with account number ****4821.\nAs of October 1, 2026, you owed: $2,310.45\nBetween October 1, 2026 and today:\nYou were charged this amount in interest: + $112.30\nYou were charged this amount in fees: + $35.00\nYou paid or were credited this amount toward the debt: – $200.00\nTotal amount of the debt now: $2,300.00\nHow can you dispute the debt?\nCall or write to us by February 24, 2027, to dispute all or part of the debt.`;

test("validation notice: read, check, add with the printed date, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(t => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.exhibits = [...(caseData.exhibits || []), { id: "X", userDescription: "Collector letter", pages: [{ rawText: t }] }];
    normalizeCaseData(); window.aiAvailable = false; saveCaseState(); renderAll(); openDebtCollectors();
  }, LETTER);
  const dialog = page.locator("dialog.app-dialog", { hasText: "Read a collection letter" });
  const opt = dialog.locator("[data-vn-ex] option", { hasText: "(looks like one)" });
  await expect(opt).toHaveCount(1);
  await dialog.getByRole("button", { name: "Read the letter" }).click();
  await expect(dialog.locator(".vn-table")).toContainText("Summit Recovery Associates LLC");
  await expect(dialog.locator(".vn-table")).toContainText("“Total amount of the debt now: $2,300.00”");
  await expect(dialog.locator(".vn-problems")).toContainText("$2,257.75");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.locator("[data-vn-received]").fill("2027-01-20");
  await dialog.getByRole("button", { name: "Add to collectors" }).click();
  await expect(dialog.locator(".vn-table")).toHaveCount(0);
  const c = await page.evaluate(() => { const c = DebtCollectors.read(caseData).collectors[0]; const ex = CaseDocs.exhibits(caseData).find(x => x.userDescription === "Collector letter"); return [c.name, c.disputeByPrinted, c.noticeReceivedOn, c.notice.cite === ex.id, ex.tags]; });
  expect(c.slice(0, 4)).toEqual(["Summit Recovery Associates LLC", "2027-02-24", "2027-01-20", true]);
  expect(c[4]).toContain("debt");

  const id = await page.evaluate(() => CaseDocs.exhibits(caseData).find(x => x.userDescription === "Collector letter").id);
  const r = await page.evaluate(async id => (await AgentTools.call("debt_collectors", { read_notice: id }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result, id);
  expect(r.check.ok).toBe(false);
  expect(r.read["Collector"] || Object.values(r.read)).toBeTruthy();
  expect(await page.evaluate(() => DocKinds.byKind("collection").read)).toBe("readValidationNotice");
});
