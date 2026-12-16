// Amend a pleading (#456): edit the filed complaint's paragraphs, redline them, and file: the facts and
// counts follow the new numbers, and the response deadline appears
const { test, expect, openApp } = require("./helpers");

const COMPLAINT = `IN THE STATE COURT OF FULTON COUNTY, STATE OF GEORGIA
JANE ROE, Plaintiff, v. ACME ROOFING, LLC, Defendant.
COMPLAINT
PARTIES
1. Plaintiff Jane Roe is a resident of Fulton County, Georgia.
2. Defendant Acme Roofing, LLC is a Georgia limited liability company.
FACTS
3. On March 8, 2026, Plaintiff and Defendant signed a contract to replace the roof of Plaintiff's home.
4. On March 9, 2026, Plaintiff paid Defendant a deposit of $5,000.
5. On April 2, 2026, rain came through the new roof and damaged the kitchen ceiling.
COUNT I - BREACH OF CONTRACT
6. Plaintiff restates paragraphs 1 through 5.
7. Defendant breached the contract by installing the roof without flashing.
`;

test("amend the complaint, see the redline, and file it", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData.partyRole = "PLAINTIFF"; caseData.timeline = []; caseData.counts = []; caseData.caseInfo.jurisdiction = "GA"; renderAll(); });
  await page.setInputFiles("#fileInput", { name: "complaint.txt", mimeType: "text/plain", buffer: Buffer.from(COMPLAINT) });
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1, null, { timeout: 20_000 });
  await page.waitForTimeout(400);
  await page.click('#documentList .exhibit-card[data-ref-kind="exhibit"] .doc-tag-standard');
  await page.selectOption("dialog select", "complaint");
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await page.locator('#documentList .exhibit-card[data-ref-kind="complaint"]').getByRole("button", { name: "Ingest" }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Apply selected" }).click();
  await page.waitForFunction(() => caseData.timeline.length === 3 && caseData.counts.length === 1);

  await page.evaluate(() => { openAmendPleading(); });
  const dlg = page.locator("dialog.app-dialog", { hasText: "Amend a pleading" });
  await dlg.getByRole("button", { name: "Start from the filed complaint" }).click();
  await expect(dlg.locator(".amend-para")).toHaveCount(7);

  // Drop ¶ 2 and reword ¶ 4
  await dlg.locator('.amend-para[data-i="1"]').getByRole("button", { name: "Remove" }).click();
  const p3 = dlg.getByLabel("Paragraph 3", { exact: true });
  await p3.fill("On March 9, 2026, Plaintiff paid Defendant a deposit of $6,000.");
  await p3.blur();
  await expect(dlg.locator(".amend-summary")).toContainText("1 paragraph reworded");
  await expect(dlg.locator('.amend-para[data-i="2"] .amend-tag')).toHaveText("was ¶ 4");

  await dlg.getByRole("tab", { name: "Redline" }).click();
  await expect(dlg.locator(".amend-redline del").first()).toBeVisible();
  await expect(dlg.locator(".amend-redline")).toContainText("$6,000.");
  if (process.env.SHOT) await dlg.screenshot({ path: process.env.SHOT });
  await dlg.getByRole("tab", { name: "What filing changes" }).click();
  await expect(dlg.locator(".amend-body")).toContainText("Breach of Contract: paragraphs 6–7 become 5–6");
  await expect(dlg.locator(".amend-body")).toContainText("Amended ¶ 5: cites ¶ 2, which was dropped; cites ¶ 3, now ¶ 2");

  // The agent reads the same draft
  const tool = await page.evaluate(() => AgentTools.get("amend_pleading").run({}, { claimEdit() { return ""; } }));
  expect(tool.result.changes.removed).toEqual([2]);

  await dlg.locator("[data-filed]").fill("2026-05-01");
  await dlg.locator("[data-served]").fill("2026-05-01");
  await dlg.getByRole("button", { name: "It's filed: update the case" }).click();
  await page.waitForFunction(() => caseData.amendments?.length === 1);
  const after = await page.evaluate(() => ({
    facts: caseData.timeline.map(t => [t.complaintParagraph, t.event]),
    count: caseData.counts[0].complaintParagraphs,
    deadline: DeadlineRules.list(caseData, { now: "2026-05-02" }).find(d => d.kind === "amended")
  }));
  expect(after.facts).toEqual([
    [2, "On March 8, 2026, Plaintiff and Defendant signed a contract to replace the roof of Plaintiff's home."],
    [3, "On March 9, 2026, Plaintiff paid Defendant a deposit of $6,000."],
    [4, "On April 2, 2026, rain came through the new roof and damaged the kitchen ceiling."]
  ]);
  expect(after.count).toEqual([5, 6]);
  expect(after.deadline.title).toBe("Their response to our amended complaint");
  expect(after.deadline.due).toBe("2026-05-18");
  await expect(dlg).toContainText("Amended pleadings on record");
});
