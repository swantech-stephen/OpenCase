// Credit report errors (#785): add a wrong item, draft and record a dispute, set the result, and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("credit report errors: item, letter, dispute, result and the agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);

  page.evaluate(() => { openCreditDispute(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Credit report errors" });
  await dialog.locator('[data-cd-new="furnisher"]').fill("Capital Bank");
  await dialog.locator('[data-cd-new="account"]').fill("1234");
  await dialog.locator('[data-cd-new="problem"]').selectOption("notMine");
  await dialog.locator('[data-cd-bureau="experian"]').check();
  await dialog.locator("[data-cd-add]").click();
  await expect(dialog.locator(".cd-items li")).toHaveCount(1);
  await expect(dialog.locator(".cd-warn")).toContainText("not yet disputed with Experian");

  await dialog.locator("[data-cd-to]").selectOption("experian");
  await dialog.locator("[data-cd-draft]").click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Credit dispute letter to Experian"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const sent = await page.evaluate(() => new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10));
  await dialog.locator("[data-cd-sent]").fill(sent);
  await dialog.locator("[data-cd-record]").click();
  await expect(dialog.locator(".cd-disputes li")).toHaveCount(1);
  await expect(dialog.locator(".cd-disputes li")).toContainText("answer due");
  await dialog.locator('[data-cd-field="result"]').selectOption("verified");
  await expect(dialog.locator(".cd-warn")).toContainText("method of verification");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  const r = await page.evaluate(async () => (await AgentTools.call("credit_dispute", { items: [{ furnisher: "Old Lender", bureaus: ["equifax"], problem: "tooOld" }], dispute: { to: "equifax", sentOn: "2026-12-01" } }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(r.items.length).toBe(2);
  expect(r.disputes.find(d => d.to === "equifax").itemIds).toEqual(["I2"]);
});
