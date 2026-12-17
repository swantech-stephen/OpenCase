// Jury instructions and verdict form (issue #181): drafted from the claims and their elements, and in the binder
const { test, expect, openApp } = require("./helpers");

test("draft jury instructions and a verdict form", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => (caseData.counts || []).length > 0);
  await page.evaluate(() => { CaseBoard.addElement(caseData, caseData.counts[0].id, "Defendant entered Lot 1 without permission"); });
  await page.locator("details.menu summary", { hasText: "Motions & trial" }).click();
  await page.getByRole("button", { name: /Jury instructions/ }).click();
  const ji = await page.evaluate(() => caseData.drafts[0]);
  expect(ji.title).toBe("Proposed Jury Instructions");
  expect(ji.html).toContain("REQUEST TO CHARGE NO. 1");
  expect(ji.html).toContain("Defendant entered Lot 1 without permission");
  expect(ji.html).toContain("Pattern instruction");
  await page.evaluate(() => document.getElementById("pleadingModal").close());

  await page.locator("details.menu summary", { hasText: "Motions & trial" }).click();
  await page.getByRole("button", { name: /Verdict form/ }).click();
  const builder = page.locator("dialog.app-dialog", { hasText: "Verdict form" });
  await builder.getByRole("button", { name: "Draft the verdict form" }).click();
  await page.waitForFunction(() => caseData.drafts[0].title === "Verdict Form");
  const vf = await page.evaluate(() => caseData.drafts[0]);
  expect(vf.title).toBe("Verdict Form");
  const n = await page.evaluate(() => caseData.counts.length);
  expect((vf.html.match(/do you find for/g) || []).length).toBe(n);
  expect(vf.html).toContain("Foreperson");
});
