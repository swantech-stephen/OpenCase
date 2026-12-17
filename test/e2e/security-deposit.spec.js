// Security deposit (#784): the deadline, a disputed charge, Damages, the demand letter and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("security deposit: deadline, deductions, damages, demand and the agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);

  page.evaluate(() => { openSecurityDeposit(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Security deposit" });
  await dialog.locator('[data-sd="state"]').selectOption("GA");
  await dialog.locator('[data-sd="amount"]').fill("1200");
  await dialog.locator('[data-sd="amount"]').dispatchEvent("change");
  await dialog.locator('[data-sd="returned"]').fill("700");
  await dialog.locator('[data-sd="returned"]').dispatchEvent("change");
  const out = await page.evaluate(() => new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10));
  await dialog.locator('[data-sd="movedOutOn"]').fill(out);
  await dialog.locator('[data-sd="movedOutOn"]').dispatchEvent("change");
  await expect(dialog.locator(".sd-due")).toContainText("Landlord's deadline");
  await dialog.locator('[data-sd-new="what"]').fill("Repaint living room");
  await dialog.locator('[data-sd-new="amount"]').fill("500");
  await dialog.locator('[data-sd-new="kind"]').selectOption("wear");
  await dialog.locator("[data-sd-add]").click();
  await expect(dialog.locator(".sd-list li")).toHaveCount(1);
  await expect(dialog.locator(".sd-total")).toContainText("$500.00");
  await expect(dialog.locator(".sd-warn")).toContainText("normal wear and tear");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await dialog.locator("[data-sd-damages]").click();
  await page.waitForFunction(() => (caseData.damages?.lines || []).some(l => l.category === "Rent and housing" && l.amount === 50000));
  await dialog.locator('[data-sd-draft="demand"]').click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Demand for return of security deposit"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const r = await page.evaluate(async () => (await AgentTools.call("security_deposit", { deductions: [{ what: "Lost key", amount: "50", kind: "other", disputed: false }] }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(r.totals.claim).toBe(50000);
  expect(r.deposit.deductions.length).toBe(2);
});
