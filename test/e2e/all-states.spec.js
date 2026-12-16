// Every state (#315): the jurisdiction picker lists all 50 states, DC and federal; a state entered from memory
// says so, and its court heading fills in.
const { test, expect, openApp } = require("./helpers");

test("every state is in the picker, and a state from memory says to check its rules", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); });
  const select = page.locator("#info-jurisdiction");
  await expect(select.locator("option")).toHaveCount(52);
  await expect(page.locator(".jurisdiction-unchecked")).toHaveCount(0); // Georgia's rules are checked
  await select.selectOption("NY");
  await expect(page.locator(".jurisdiction-unchecked")).toContainText("New York");
  await expect(page.locator("#info-courtType option")).toHaveText(["Supreme Court"]);
  const lines = await page.evaluate(() => Jurisdictions.headerLines(Jurisdictions.forCase(caseData), { courtType: caseData.caseInfo.courtType, county: "Kings" }));
  expect(lines).toEqual(["SUPREME COURT OF THE STATE OF NEW YORK", "COUNTY OF KINGS"]);
});
