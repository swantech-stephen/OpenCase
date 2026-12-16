// Collect a judgment (#455): record the judgment and a payment, see the balance, mark a step and draft asset discovery
const { test, expect, openApp } = require("./helpers");

test("record a judgment and a payment, then draft post-judgment discovery", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.jurisdiction = "GA";
    Object.assign(caseData.caseInfo, { plaintiff: "Ann Lee", defendant: "Bob Ray", caseNumber: "25-CV-1" });
    renderAll();
    openJudgmentCollection();
  });
  const jc = page.locator("dialog[open] .jc");
  await expect(jc.locator('[data-f="against"]')).toHaveValue("Bob Ray");
  await jc.locator('[data-f="amount"]').fill("10000");
  await jc.locator('[data-f="amount"]').dispatchEvent("change");
  await jc.locator('[data-f="enteredOn"]').fill("2025-01-01");
  await jc.locator('[data-f="enteredOn"]').dispatchEvent("change");
  await expect(jc.locator(".jc-balance")).toContainText("$10,000.00");
  await jc.locator('[data-pay="on"]').fill("2025-03-01");
  await jc.locator('[data-pay="amount"]').fill("1000");
  await jc.getByRole("button", { name: "Add payment" }).click();
  await expect(jc.locator(".jc-table tbody tr")).toHaveCount(1);
  await expect(jc.locator(".jc-balance")).toContainText("$9,000.00");
  await expect(jc.locator(".jc-steps")).toContainText("Renew before");
  const firstStep = jc.locator("[data-step]").first();
  await firstStep.fill("2025-02-01");
  await firstStep.dispatchEvent("change");
  await expect(jc.locator(".jc-steps li.is-done")).toHaveCount(1);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await jc.getByRole("button", { name: "Draft asset discovery" }).click();
  expect(await page.evaluate(() => caseData.drafts?.some(d => /Post-Judgment/.test(d.title)))).toBe(true);
  expect(await page.evaluate(() => DeadlineRules.list(caseData).some(d => d.id === "judgment-renewal"))).toBe(true);
});
