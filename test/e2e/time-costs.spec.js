// Time and costs (issue #176): log time and a cost, put the costs in damages, draft the schedule
const { test, expect, openApp } = require("./helpers");

test("log time and costs, include costs in damages, draft the schedule", async ({ page }) => {
  await openApp(page);
  await page.locator("details.menu summary", { hasText: "Case" }).click();
  await page.getByRole("button", { name: /^Time and costs/ }).click();
  const form = page.locator(".tc-form");
  await form.locator('[name="hours"]').fill("1.5");
  await form.locator('[name="rate"]').fill("$200");
  await form.locator('[name="description"]').fill("Draft complaint");
  await form.getByRole("button", { name: "Add" }).click();
  await form.locator('[name="kind"]').selectOption("cost");
  await form.locator('[name="amount"]').fill("$211");
  await form.locator('[name="description"]').fill("Filing fee");
  await form.getByRole("button", { name: "Add" }).click();
  await expect(page.locator(".tc-totals")).toContainText("Fees $300.00 (1.5 h) · Costs $211.00");

  await page.getByLabel("Include costs in damages").check();
  expect(await page.evaluate(() => Damages.kept(caseData).filter(l => l.fromCosts).map(l => l.amount))).toEqual([21100]);

  await page.getByRole("button", { name: "Draft fee and cost schedule" }).click();
  const d = await page.evaluate(() => caseData.drafts[0]);
  expect(d.title).toBe("Schedule of Attorney's Fees and Costs");
  expect(d.html).toContain("Draft complaint");
  expect(d.html).toContain("$511.00");
});
