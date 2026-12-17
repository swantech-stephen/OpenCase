// Disclosure statement (#694): diversity makes a person file, the other side's business is flagged until its statement
// is on file, our draft, and the agent's disclosure_statement tool.
const { test, expect, openApp } = require("./helpers");

test("disclosure statement: diversity, theirs, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "US"; caseData.caseInfo.defendant = "Acme Feed, Inc."; caseData.caseInfo.plaintiff = "Jane Doe"; });
  const ourRole = await page.evaluate(() => getDocumentContext().activeRole);

  page.evaluate(() => { openDisclosureStatement(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Disclosure statement" });
  await dialog.locator('[data-ds="diversity"]').check();
  if (/plaintiff/i.test(ourRole)) {
    await expect(dialog.locator(".ds-warn", { hasText: "Acme Feed, Inc. looks like a business" })).toBeVisible();
    await expect(dialog.locator(".ds-warn", { hasText: "even a person" })).toBeVisible();
    await dialog.locator('[data-ds="citizenship"]').fill("Georgia");
    await dialog.locator('[data-ds="citizenship"]').dispatchEvent("change");
    await dialog.locator("[data-ds-their]").first().fill("2027-01-02");
    await dialog.locator("[data-ds-their]").first().dispatchEvent("change");
    await expect(dialog.locator(".ds-warn", { hasText: "Acme Feed" })).toHaveCount(0);
  }
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft our statement" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Disclosure statement"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("disclosure_statement").run({ diversity: false }, ctx);
  });
  expect(out.result.review.federal).toBe(true);
  expect(out.result.review.theirs.length + 1).toBeGreaterThan(1);
});
