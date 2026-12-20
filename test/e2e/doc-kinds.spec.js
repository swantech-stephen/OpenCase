// Suggest the right reader on a document's card (#1199): a pay stub's card offers Hours and pay, Read it reads it
// there and opens the area; "Not this" on a bank statement is remembered through a reload.
const { test, expect, openApp } = require("./helpers");

const STUB = `ACME FARMS LLC  EARNINGS STATEMENT\nPay Period: 03/01/2026 - 03/15/2026   Pay Date: 03/20/2026\nRegular Hours 80.00 Rate 18.50  Gross Pay 1,480.00\nFederal Income Tax 120.00  Social Security 91.76  Medicare 21.46\nNet Pay 1,180.20`;
const BANK = `First Valley Bank  Statement Period 02/01/2026 through 02/28/2026\nAccount Number ****4421\nBeginning Balance $2,310.44\nDeposits and Other Credits 3,200.00\nEnding Balance $2,523.33`;

test("document card suggests a reader; read it; not this is remembered", async ({ page }) => {
  await openApp(page);
  await page.evaluate(([stub, bank]) => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.exhibits = [...(caseData.exhibits || []), { id: "Stub", userDescription: "March stub", pages: [{ rawText: stub }] }, { id: "Bank", userDescription: "Feb statement", pages: [{ rawText: bank }] }];
    normalizeCaseData(); window.aiAvailable = false; saveCaseState(); renderAll(); setWorkspaceTab?.("exhibits");
  }, [STUB, BANK]);
  const stubCard = page.locator(".exhibit-card", { hasText: "March stub" });
  const bankCard = page.locator(".exhibit-card", { hasText: "Feb statement" });
  await expect(stubCard.locator(".doc-kind-hint")).toContainText("This looks like a pay stub");
  await expect(bankCard.locator(".doc-kind-hint")).toContainText("a bank or card statement");
  if (process.env.SHOT) await stubCard.screenshot({ path: process.env.SHOT });
  await bankCard.getByRole("button", { name: "Not this" }).click();
  await expect(bankCard.locator(".doc-kind-hint")).toHaveCount(0);
  await stubCard.getByRole("button", { name: "Read it" }).click();
  await expect(page.locator("dialog.app-dialog", { hasText: "Read pay stubs" })).toBeVisible();
  expect(await page.evaluate(() => (caseData.payStubs?.stubs || []).map(s => [s.gross, s.net]))).toEqual([[148000, 118020]]);
  await page.locator("dialog.app-dialog", { hasText: "Read pay stubs" }).getByRole("button", { name: "Close" }).click();
  await expect(stubCard.locator(".doc-kind-hint")).toHaveCount(0);
  await page.evaluate(() => { saveCaseState(); });
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForFunction(() => window.caseData && CaseDocs.exhibits(caseData).some(x => x.userDescription === "Feb statement"), null, { timeout: 20_000 });
  await page.evaluate(() => setWorkspaceTab?.("exhibits"));
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.readerDone || x.readerSkip).map(x => [x.readerDone || "", (x.readerSkip || []).join()]))).toEqual([["paystub", ""], ["", "bank"]]);
  await expect(page.locator(".exhibit-card", { hasText: "Feb statement" })).toBeVisible();
  await expect(page.locator(".doc-kind-hint")).toHaveCount(0);
  const looks = await page.evaluate(async () => (await AgentTools.get("list_documents").run({}, {})).result.documents.filter(d => d.looksLike).length);
  expect(looks).toBe(0);
});
