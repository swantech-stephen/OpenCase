// Trial brief (#533): the window shows the gaps and what the brief is built from, takes the theory, and drafts
const { test, expect, openApp } = require("./helpers");

test("trial brief: gaps shown, theory saved, brief drafted from the record", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.counts = [{ id: "c1", title: "Breach of contract", description: "They did not pay.", answer: "", servedBy: "PLAINTIFF" }];
    const ex = CaseDocs.add(caseData, { name: "Invoice.pdf", description: "The unpaid invoice", pages: [{ rawText: "Invoice 1001, total $500.00" }] }, "exhibits");
    const el = CaseBoard.addElement(caseData, "c1", "A contract existed");
    CaseBoard.addElement(caseData, "c1", "They breached it");
    const exhibit = CaseDocs.exhibits(caseData)[0];
    const card = CaseBoard.addCard(caseData, "exhibit", CaseBoard.uidOf(exhibit, "ex"));
    CaseBoard.connect(caseData, card.id, el.card.id, "proves");
    caseData.people = [{ id: "p1", name: "Pat Witness", role: "Witness", notes: "Signed the contract" }];
    caseData.trialExhibits = [ProductionExport.keyOf(exhibit)];
    renderAll();
    openTrialBrief();
  });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".tb") });
  await expect(dlg.locator(".tb-gaps")).toContainText("They breached it");
  await expect(dlg.locator(".tb-gaps")).toContainText("theory of the case");
  await expect(dlg.locator(".tb-built")).toContainText("Pat Witness");
  await expect(dlg.locator(".tb-built")).toContainText("The unpaid invoice");
  await dlg.locator("[name=theory]").fill("They signed, we delivered, they never paid.");
  await page.screenshot({ path: info.outputPath("trial-brief.png") });
  await dlg.getByRole("button", { name: "Draft the trial brief" }).click();
  await page.waitForFunction(() => caseData.drafts[0] && caseData.drafts[0].type === "trial-brief");
  const html = await page.evaluate(() => caseData.drafts[0].html);
  expect(html).toContain("TRIAL BRIEF");
  expect(html).toContain("They signed, we delivered, they never paid.");
  expect(html).toContain("No proof in the record yet");
  expect(html).toContain("Pat Witness");
  expect(await page.evaluate(() => caseData.trialBrief.theory)).toBe("They signed, we delivered, they never paid.");
});
