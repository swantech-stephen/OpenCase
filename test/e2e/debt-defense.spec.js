// Sued over a debt (#775): facts, the time limit, papers, defenses, drafts and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("sued over a debt: time limit, papers, defenses and drafts", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "GA"; });

  page.evaluate(() => { openDebtDefense(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Sued over a debt" });
  for (const [k, v] of [["plaintiff", "Acme Debt Buyers LLC"], ["originalCreditor", "Big Bank"], ["account", "1234"], ["lastPaymentOn", "2019-03-15"], ["suedOn", "2024-06-01"], ["claimed", "2500"]]) {
    await dialog.locator(`[data-debt="${k}"]`).fill(v);
    await dialog.locator(`[data-debt="${k}"]`).dispatchEvent("change");
  }
  await dialog.locator('[data-debt="kind"]').selectOption("card");
  await dialog.locator('[data-debt="buyer"]').check();
  await expect(dialog.locator(".debt-maybe")).toContainText("May be after the time limit");
  await dialog.locator('[data-debt-paper="billOfSale"]').check();
  await expect(dialog.locator('[data-debt-paper="billOfSale"]')).toBeChecked();
  await expect(dialog.locator(".debt-def", { hasText: "Lack of standing" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await dialog.locator('[data-debt-draft="dispute"]').click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Debt Dispute Letter"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Debt Dispute Letter").html)).toContain("ending in 1234");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => (await AgentTools.call("debt_defense", { draft: "defenses" }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(out.drafted).toBe("Defenses for My Answer (debt case)");
  expect(out.timeLimit.verdict).toBe("maybe");
  expect(out.defenses.map(d => d.name)).toContain("Statute of limitations");
});
