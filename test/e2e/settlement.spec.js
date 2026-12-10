// Settlement (issue #175): log offers, then draft a demand letter and a mediation statement from the case
const { test, expect, openApp } = require("./helpers");

test("offers log, demand letter and mediation statement", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => (caseData.timeline || []).length > 0);
  await page.evaluate(() => { Damages.addLine(caseData, { category: Damages.CATEGORIES[0], description: "Straw", amount: "$412", cite: "Ex. 1, Pg 1" }); });
  const open = async () => {
    await page.locator("details.menu summary", { hasText: "More" }).click();
    await page.getByRole("button", { name: /Settlement \(offers/ }).click();
  };
  await open();
  const form = page.locator(".settle-form");
  await form.locator('[name="date"]').fill("2026-05-01");
  await form.locator('[name="amount"]').fill("$5,000");
  await form.getByRole("button", { name: "Add offer" }).click();
  await form.locator('[name="date"]').fill("2026-05-10");
  await form.locator('[name="from"]').selectOption("them");
  await form.locator('[name="amount"]').fill("1500");
  await form.getByRole("button", { name: "Add offer" }).click();
  await expect(page.locator(".settle-gap")).toContainText("$3,500.00");
  await page.locator('.settle-drafts [name="demand"]').fill("$4,000");
  await page.locator('.settle-drafts [name="deadline"]').fill("2026-07-01");
  await page.getByRole("button", { name: "Draft demand letter" }).click();
  const demand = await page.evaluate(() => ({ title: caseData.drafts[0].title, html: caseData.drafts[0].html || caseData.drafts[0].content || "" }));
  expect(demand.title).toBe("Settlement Demand Letter");
  expect(demand.html).toContain("$4,000.00");
  expect(demand.html).toContain("2026-07-01");
  expect(demand.html).toContain("data-damages-schedule");
  expect(demand.html).not.toMatch(/#\[/);

  await page.evaluate(() => document.getElementById("pleadingModal").close()); // the draft opened in the editor
  await open();
  await page.getByRole("button", { name: "Draft mediation statement" }).click();
  const med = await page.evaluate(() => caseData.drafts[0].html || caseData.drafts[0].content || "");
  expect(med).toContain("CONFIDENTIAL MEDIATION STATEMENT");
  expect(med).toContain("Risks and open issues");
  expect(med).toMatch(/offered \$5,000\.00/);
});
