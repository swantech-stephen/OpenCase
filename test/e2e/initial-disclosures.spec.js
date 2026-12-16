// Initial disclosures (#457): drafted from People, the exhibits and the damages, the insurance kept for next time,
// and later additions raise "Supplement your disclosures?" in Next steps
const { test, expect, openApp } = require("./helpers");

test("draft initial disclosures from the case, then get reminded to supplement", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.interrogatories?.length === 6);
  await page.evaluate(() => {
    caseData.caseInfo.caseNumber = caseData.caseInfo.caseNumber || "25-CV-1";
    People.add(caseData, { name: "Carol Diaz", role: "Witness", contact: "555-0100", notes: "Saw the pigs escape" });
    saveCaseState();
    generateCourtDocument("initial-disclosures");
  });
  const form = page.locator("dialog.app-dialog", { hasText: "Insurance that may cover" });
  await form.locator("#tpl-input-insurance").fill("Acme Mutual, policy 123, limits $100,000");
  await form.getByRole("button", { name: /Create|Generate/ }).click();
  await page.waitForFunction(() => caseData.drafts[0]?.title === "Initial Disclosures");
  const draft = await page.evaluate(() => caseData.drafts[0].html);
  expect(draft).toContain("INITIAL DISCLOSURES");
  expect(draft).toContain("Carol Diaz</strong> (witness). Contact: 555-0100. Subjects: Saw the pigs escape.");
  expect(draft).toContain("Documents, Electronically Stored Information");
  expect(draft).toContain("Acme Mutual, policy 123");
  expect(await page.evaluate(() => caseData.disclosures.insurance)).toBe("Acme Mutual, policy 123, limits $100,000");

  // Nothing new yet; then a new witness is added
  expect(await page.evaluate(() => ProSeGuide.nextSteps(caseData, { limit: 0 }).some(s => s.id === "supplement-disclosures"))).toBe(false);
  await page.evaluate(() => { People.add(caseData, { name: "Eve Moss", role: "Witness" }); saveCaseState(); });
  const step = await page.evaluate(() => ProSeGuide.nextSteps(caseData, { limit: 0 }).find(s => s.id === "supplement-disclosures"));
  expect(step.detail).toContain("1 person (Eve Moss)");

  const tool = await page.evaluate(() => AgentTools.get("initial_disclosures").run({}, { claimEdit() { return ""; } }));
  expect(tool.result.added_since.people).toEqual(["Eve Moss"]);
  expect(tool.result.insurance).toContain("Acme Mutual");

  // The form remembers the insurance next time
  await page.evaluate(() => { generateCourtDocument("initial-disclosures"); });
  await expect(page.locator("dialog.app-dialog #tpl-input-insurance")).toHaveValue("Acme Mutual, policy 123, limits $100,000");
});
