// Their production (#120): log what they produced, read its Bates numbers, link it to our RFPs, flag the gaps,
// and draft a deficiency letter that is logged in Correspondence and conferences
const { test, expect, openApp } = require("./helpers");

test("logging their production and drafting a deficiency letter", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.caseInfo.plaintiff = "Ann Smith"; caseData.caseInfo.defendant = "Bob Jones"; caseData.caseInfo.caseNumber = "26-CV-0120";
    caseData.documentRequests = [
      { id: "r1", servedBy: "PLAINTIFF", text: "All invoices for the repairs.", status: "Produced", response: "See documents produced.", servedOn: "2026-01-02" },
      { id: "r2", servedBy: "PLAINTIFF", text: "All emails about the lease.", status: "Objection", response: "Overly broad.", servedOn: "2026-01-02" },
      { id: "r3", servedBy: "PLAINTIFF", text: "All photographs of the unit.", status: "", response: "", servedOn: "2026-01-02" }
    ];
    const ex = (desc, texts) => ({ kind: "exhibit", userDescription: desc, description: "", pages: texts.map(t => ({ rawText: t, sourceFile: `${desc}.pdf` })) });
    caseData.documents = [ex("RFP 1 - repair invoices", ["Invoice JONES000001", "Invoice JONES000002"]), ex("Their cover letter", ["JONES000003 letter"])];
    CaseDocs.reindex(caseData);
    saveCaseState(); renderAll();
  });

  await page.locator("details.menu summary", { hasText: "Evidence" }).click();
  await page.getByRole("button", { name: /^Their production/ }).click();
  const dialog = page.locator("dialog.app-dialog");
  await dialog.locator("[name=date]").fill("2026-02-15");
  await dialog.locator("[name=label]").fill("Defendant's first production");
  await dialog.locator(".their-prod-picks input").nth(0).check();
  await dialog.locator(".their-prod-picks input").nth(1).check();
  await dialog.getByRole("button", { name: "Log production" }).click();
  await expect(page.locator("body")).toContainText("Logged 2 documents, linked to RFP 1 from their names.");
  const rows = dialog.locator(".their-prod-table tbody tr");
  await expect(rows.nth(0)).toContainText("JONES000001 – JONES000002");
  await expect(rows.nth(1)).toContainText("Objected, and no documents were produced.");
  await expect(rows.nth(2)).toContainText("No response; it was due");
  await expect(dialog.locator(".their-prod-flag")).toHaveText("2 need follow-up");

  // Link the cover letter to RFP 2 by hand: now a partial production
  await rows.nth(1).locator("select").selectOption({ label: "Exhibit 2" });
  await expect(rows.nth(1)).toContainText("JONES000003");
  await expect(rows.nth(1)).toContainText("only some documents produced");

  await dialog.getByRole("button", { name: "Draft deficiency letter" }).click();
  await expect(page.locator("body")).toContainText("Drafted the deficiency letter for 2 requests");
  const draft = await page.evaluate(() => caseData.drafts[0]);
  expect(draft.title).toBe("Discovery Deficiency Letter");
  expect(draft.html).toContain("Request for Production No. 2");
  expect(draft.html).toContain("Request for Production No. 3");
  expect(draft.html).not.toContain("Request for Production No. 1:");
  expect(draft.html).toContain("JONES000003");
  const log = await page.evaluate(() => caseData.correspondence);
  expect(log).toHaveLength(1);
  expect(log[0].topic).toMatch(/Deficiency letter/);
  expect(log[0].requests).toHaveLength(2);
  await page.evaluate(() => document.getElementById("pleadingModal").close());

  // Kept after a reload
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForFunction(() => window.caseStateLoaded === true);
  expect(await page.evaluate(() => [caseData.theirProductions.length, caseData.documentRequests[1].receivedDocs.length])).toEqual([1, 1]);
});
