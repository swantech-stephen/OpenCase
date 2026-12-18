// Warn before closing a panel with an item not added (#1029): Add it, Discard, Keep editing.
const { test, expect, openApp } = require("./helpers");

test("closing a panel with an item typed asks to add it, discard it or keep editing", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); });
  const open = async () => { await page.evaluate(() => { openDebtRelief(); }); return page.locator("dialog.app-dialog", { hasText: "Debt relief company fees" }); };
  const ask = page.locator("dialog.app-dialog", { hasText: "Add what you typed?" });

  // Nothing typed: closes right away
  let panel = await open();
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toHaveCount(0);

  // Keep editing (Close button)
  panel = await open();
  await panel.locator("#drfCreditor").fill("Bank A");
  await panel.locator("#drfEnrolled").fill("1000");
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(ask).toContainText('"Bank A, 1000" isn\'t added yet.');
  await ask.getByRole("button", { name: "Keep editing" }).click();
  await expect(panel).toBeVisible();
  await expect(panel.locator("#drfCreditor")).toHaveValue("Bank A");

  // Add it (Escape)
  await panel.locator("#drfCreditor").focus();
  await page.keyboard.press("Escape");
  await ask.getByRole("button", { name: "Add it" }).click();
  await expect(panel).toHaveCount(0);
  expect(await page.evaluate(() => DebtRelief.read(caseData).debts.map(d => d.creditor))).toEqual(["Bank A"]);

  // Discard
  panel = await open();
  await panel.locator("#drfCreditor").fill("Bank B");
  await panel.getByRole("button", { name: "Close" }).click();
  await ask.getByRole("button", { name: "Discard" }).click();
  await expect(panel).toHaveCount(0);
  expect(await page.evaluate(() => DebtRelief.read(caseData).debts.length)).toBe(1);

  // Add it, but the panel refuses (no creditor): stays open
  panel = await open();
  await panel.locator("#drfEnrolled").fill("50");
  await panel.getByRole("button", { name: "Close" }).click();
  await ask.getByRole("button", { name: "Add it" }).click();
  await expect(panel).toBeVisible();
});
