// Fee waiver (#499): fill the form → the numbers against the guideline → draft the affidavit; a denial puts the
// pay-by date on the calendar; the agent tool saves numbers.
const { test, expect, openApp } = require("./helpers");

test("fee waiver form shows the numbers and drafts the affidavit", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jane Doe", defendant: "Roe LLC" }; renderAll(); openFeeWaiver(); });
  const box = page.locator(".fee-waiver");
  await box.locator('[name="household"]').fill("3");
  await box.locator('[data-fw-group="income"][name="wages"]').fill("2000");
  await box.locator('[data-fw-group="expenses"][name="housing"]').fill("1200");
  await box.locator('[name="benefits"][value="snap"]').check();
  await expect(box.locator(".fw-summary")).toContainText("this income is 90% of it");
  await expect(box.locator(".fw-summary")).toContainText("SNAP");
  await box.locator('[name="outcome"]').selectOption("denied");
  await box.locator('[name="payBy"]').fill("2027-02-01");
  await box.locator('[name="payBy"]').dispatchEvent("change");
  await expect(box).toContainText("On the calendar: pay the filing fee");
  expect(await page.evaluate(() => caseData.clerkCalendarEvents.filter(e => e.feeWaiver).map(e => e.date))).toEqual(["2027-02-01"]);
  await page.screenshot({ path: test.info().outputPath("fee-waiver.png") });
  await box.locator("[data-fw-draft]").click();
  const draft = await page.evaluate(() => { document.getElementById("pleadingModal")?.close(); return { title: caseData.drafts[0].title, html: caseData.drafts[0].html }; });
  expect(draft.title).toMatch(/Affidavit of Indigence|Declaration/);
  expect(draft.html).toContain("$2,000");
  expect(draft.html).toContain("JANE DOE");

  const out = await page.evaluate(() => AgentTools.get("save_fee_waiver").run({ household: 1, expenses: { food: 300 } }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(out.result.numbers.monthlyExpenses).toBe(1500);
  expect(out.result.numbers.household).toBe(1);
  const read = await page.evaluate(() => AgentTools.get("fee_waiver_numbers").run({}));
  expect(read.result.numbers.monthlyIncome).toBe(2000);
  expect(read.result.law.name).toBeTruthy();
});
