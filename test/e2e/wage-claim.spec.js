// Unpaid wages and overtime (#781): add and paste weeks, the totals, Damages, the demand letter and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("unpaid wages: weeks, overtime, damages, the demand letter and the agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);

  page.evaluate(() => { openWageClaim(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Unpaid wages and overtime" });
  await dialog.locator('[data-wc="employer"]').fill("Hollow Mills");
  await dialog.locator('[data-wc="employer"]').dispatchEvent("change");
  await dialog.locator('[data-wc="rate"]').fill("20");
  await dialog.locator('[data-wc="rate"]').dispatchEvent("change");
  const week = await page.evaluate(() => new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10));
  await dialog.locator('[data-wc-new="weekOf"]').fill(week);
  await dialog.locator('[data-wc-new="hours"]').fill("50");
  await dialog.locator('[data-wc-new="paid"]').fill("1000");
  await dialog.locator("[data-wc-add]").click();
  await expect(dialog.locator(".wc-table tbody tr")).toHaveCount(1);
  await expect(dialog.locator(".wc-total")).toContainText("$100.00");

  const week2 = await page.evaluate(() => new Date(Date.now() - 53 * 86400000).toISOString().slice(0, 10));
  await dialog.locator(".wc-paste summary").click();
  await dialog.locator("[data-wc-paste]").fill(`${week2}, 45, 800`);
  await dialog.locator("[data-wc-import]").click();
  await expect(dialog.locator(".wc-table tbody tr")).toHaveCount(2);
  await expect(dialog.locator(".wc-total")).toContainText("$250.00");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await dialog.locator("[data-wc-damages]").click();
  await page.waitForFunction(() => (caseData.damages?.lines || []).some(l => l.category === "Lost wages" && l.amount === 25000));
  await dialog.locator("[data-wc-draft]").click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Demand for unpaid wages"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => (await AgentTools.call("unpaid_wages", { addToDamages: true, weeks: [{ weekOf: new Date(Date.now() - 46 * 86400000).toISOString().slice(0, 10), hours: 40, paid: "700" }] }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(out.totals.unpaid).toBe(35000);
  const lines = await page.evaluate(() => caseData.damages.lines.filter(l => l.category === "Lost wages").map(l => l.amount));
  expect(lines).toEqual([35000]);
});
