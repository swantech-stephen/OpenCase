// Enforce a settlement (#690): fill in from the settlement agreement, the owed amount and warnings, the demand letter,
// the motion, and the agent's enforce_settlement tool.
const { test, expect, openApp } = require("./helpers");

test("enforce a settlement: fill in, warnings, letter, motion, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.settlement = { ...(caseData.settlement || {}), agreement: { payer: "Defendant", amount: 500000, payBy: "2026-11-01", prejudice: "with" } }; });

  page.evaluate(() => { openEnforceSettlement(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Enforce a settlement" });
  await dialog.getByRole("button", { name: "Fill in from the settlement agreement" }).click();
  await expect(dialog.locator('[data-es="terms"]')).toHaveValue(/Defendant pays \$5,000\.00/);
  await dialog.locator('[data-es="paid"]').fill("1,500");
  await dialog.locator('[data-es="paid"]').dispatchEvent("change");
  await expect(dialog.locator(".es-owed")).toContainText("$3,500.00");
  await dialog.locator('[data-es="breach"]').fill("Defendant paid $1,500 and stopped.");
  await dialog.locator('[data-es="breach"]').dispatchEvent("change");
  await dialog.locator('input[name="es-dismissed"][value="plain"]').check();
  await expect(dialog.locator(".es-warn", { hasText: "Kokkonen" })).toBeVisible();
  await expect(dialog.locator(".es-warn", { hasText: "written demand" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft demand letter" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Settlement enforcement demand"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await dialog.getByRole("button", { name: "Draft the motion" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Motion to enforce settlement"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion to enforce settlement").html)).toContain("$3,500.00 remains due");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("enforce_settlement").run({ demandSentOn: "2026-11-10", ask: "perform" }, ctx);
  });
  expect(out.result.unpaid).toBe("$3,500.00");
  expect(out.result.warnings.some(w => /written demand/.test(w))).toBe(false);
});
