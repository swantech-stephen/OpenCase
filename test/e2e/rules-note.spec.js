// Court rules note (issue #315): the case details say which rule values are unchecked or missing for the picked court
const { test, expect, openApp } = require("./helpers");

test("rules note: names unchecked values for a new state and not for a checked court", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "TX"; renderAll(); });
  const note = page.locator("#rulesNote");
  await expect(note).toBeVisible();
  await expect(note).toContainText("Not yet checked against the rule text: answer period");
  if (process.env.RULES_SHOT) await note.locator("xpath=..").screenshot({ path: process.env.RULES_SHOT });
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "US"; renderAll(); });
  await expect(page.locator("#rulesNote")).not.toContainText("Not yet checked");
});
