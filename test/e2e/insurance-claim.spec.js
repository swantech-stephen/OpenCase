// Insurance claim (#786): claim details, a contact, an offer (shared with Settlement), the demand letter, the agent tool.
const { test, expect, openApp } = require("./helpers");

test("insurance claim: details, contact log, offers, demand and the agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { Damages.addLine(caseData, { category: "Repair and replacement", description: "Fence repair", amount: "1800" }); });

  page.evaluate(() => { openInsuranceClaim(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Insurance claim" });
  await dialog.locator('[data-ic="insurer"]').fill("Acme Mutual");
  await dialog.locator('[data-ic="insurer"]').dispatchEvent("change");
  await dialog.locator('[data-ic="whose"]').selectOption("theirs");
  await expect(dialog.locator(".ic-warn")).toContainText("recorded statement");
  await expect(dialog.locator(".ic-dmg")).toContainText("$1,800.00");

  await dialog.locator('[data-ic-new="on"]').fill("2026-12-10");
  await dialog.locator('[data-ic-new="who"]').fill("Sam");
  await dialog.locator('[data-ic-new="said"]').fill("Claim opened");
  await dialog.locator('[data-ic-new="promised"]').fill("Inspect the fence");
  await dialog.locator('[data-ic-new="followUpOn"]').fill("2026-12-12");
  await dialog.locator("[data-ic-log]").click();
  await expect(dialog.locator(".ic-log li")).toHaveCount(1);

  await dialog.locator('[data-ic-offer="date"]').fill("2026-12-14");
  await dialog.locator('[data-ic-offer="amount"]').fill("900");
  await dialog.locator("[data-ic-add-offer]").click();
  await expect(dialog.locator(".ic-offers li")).toContainText("$900.00");
  expect(await page.evaluate(() => Settlement.offers(caseData).some(o => o.amount === 90000 && o.from === "them"))).toBe(true);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await dialog.locator("[data-ic-draft]").click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Demand to Acme Mutual"));
  const html = await page.evaluate(() => caseData.drafts.find(d => d.title === "Demand to Acme Mutual").html);
  expect(html).toContain("Fence repair");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const r = await page.evaluate(async () => (await AgentTools.call("insurance_claim", { claimNumber: "C-77", demandSentOn: "2026-12-15" }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(r.claim.claimNumber).toBe("C-77");
  expect(r.demandDue).toBe("2027-01-14");
});
