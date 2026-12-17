// Defective product or warranty (#863): the purchase, warranty, repairs, drafts, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("product warranty: record, repairs, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openProductWarranty(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Defective product or warranty" });
  const set = async (k, v) => { const i = dialog.locator(`[data-pwy="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await set("product", "Refrigerator");
  await set("seller", "Big Store");
  await set("price", "1,299.99");
  await expect(dialog.locator('[data-pwy="price"]')).toHaveValue("1299.99");
  await set("boughtOn", "2099-01-15");
  await expect(dialog.locator(".pwy-due", { hasText: "2103-01-15" })).toBeVisible();
  await dialog.locator('[data-pwy="warrantyKind"]').selectOption("limited");
  await set("warrantyMonths", "12");
  await expect(dialog.locator(".pwy-dates", { hasText: "2100-01-15" })).toBeVisible();
  await set("problem", "stops cooling");
  await dialog.locator('[data-pwy="unsafe"]').check();
  await expect(dialog.locator(".pwy-warn", { hasText: "SaferProducts.gov" })).toBeVisible();
  await dialog.locator('.pwy-add [data-new="date"]').fill("2099-03-01");
  await dialog.locator('.pwy-add [data-new="asked"]').fill("repair under warranty");
  await dialog.locator('.pwy-add [data-new="answer"]').fill("no parts");
  await dialog.getByRole("button", { name: "Add request" }).click();
  await expect(dialog.locator(".pwy-list", { hasText: "no parts" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: notice of defect" }).click();
  await expect(page.getByText('Drafted "Notice of defect and breach of warranty"')).toBeVisible();
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Notice of defect and breach of warranty").html)).toContain("stops cooling");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("product_warranty", { set: { want: "refund", demandSentOn: "2099-04-01", demandDays: 10 }, draft: "demand" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { price: r.result.record.price, answer: r.result.dates.demandAnswerBy, drafted: r.result.drafted, html: caseData.drafts.find(d => d.title === r.result.drafted).html.includes("refund $1,299.99"), dl: DeadlineRules.list(caseData, { now: "2099-04-02" }).some(d => d.id === "pwy-demand") };
  });
  expect(out).toEqual({ price: "$1,299.99", answer: "2099-04-11", drafted: "Demand letter: defective product", html: true, dl: true });
  await expect(dialog.getByRole("button", { name: "Card charge dispute" })).toBeVisible();
});
