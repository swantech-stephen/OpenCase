// Summary judgment from the proof chart (#173): tick and edit the undisputed facts, see the elements that would
// fail, and make a draft citing the record
const { test, expect, openApp } = require("./helpers");

test("draft a statement of undisputed facts from the proof chart", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.counts = [{ id: "c1", title: "Breach of contract", description: "They failed to pay rent.", answer: "", servedBy: "PLAINTIFF" }];
    caseData.timeline = [
      { date: "2026-01-02", event: "The parties signed the lease. #[Exhibit 1, Pg 1]", status: "Admitted", response: "Admitted in the Answer, para. 4.", servedBy: "PLAINTIFF" },
      { date: "2026-03-01", event: "Defendant stopped paying rent.", status: "Denied", servedBy: "PLAINTIFF" },
      { date: "2026-02-01", event: "Rent was $900 a month.", status: "Pending", servedBy: "PLAINTIFF" }
    ];
    const B = CaseBoard;
    const ev = i => B.addCard(caseData, "event", B.uidOf(caseData.timeline[i], "ev"));
    const contract = B.addElement(caseData, "c1", "A valid contract existed").card;
    const breach = B.addElement(caseData, "c1", "Defendant breached it").card;
    const amount = B.addElement(caseData, "c1", "The rent owed").card;
    B.connect(caseData, ev(0).id, contract.id, "proves");
    B.connect(caseData, ev(1).id, breach.id, "proves");
    B.connect(caseData, ev(2).id, amount.id, "supports");
    renderAll();
  });

  await page.locator("details.menu summary", { hasText: "Motions & trial" }).click();
  await page.getByRole("button", { name: /^Summary judgment/ }).click();
  const dialog = page.getByRole("dialog", { name: "Summary judgment" });
  await expect(dialog.locator(".sj-fact")).toHaveCount(2);
  await expect(dialog.locator(".sj-fact").first()).toContainText("Admitted");
  await expect(dialog.locator(".sj-fact").first().locator(".sj-cites")).toHaveText("Admitted in the Answer, para. 4; Ex. 1, Pg 1");
  await expect(dialog.locator(".sj-problems")).toContainText("Defendant breached it");

  // Edit the second fact's wording, then make the draft
  await dialog.getByRole("textbox", { name: "Fact 2" }).fill("Rent under the lease was $900 per month.");
  await dialog.getByRole("button", { name: "Make draft" }).click();
  const draft = await page.evaluate(() => caseData.drafts[0]);
  expect(draft.title).toBe("Statement of Undisputed Material Facts");
  expect(draft.html).toContain("STATEMENT OF UNDISPUTED MATERIAL FACTS");
  expect(draft.html).toContain("The parties signed the lease. (Admitted in the Answer, para. 4; Ex. 1, Pg 1.)");
  expect(draft.html).toContain("Rent under the lease was $900 per month.");
  expect(draft.html).toContain("A valid contract existed. See SUMF ¶ 1.");
  expect(draft.html).toMatch(/Defendant breached it\.<p[^>]*>\[Drafting note: Disputed/);
  expect(draft.html).toContain("APPENDIX OF EXHIBITS CITED");
});
