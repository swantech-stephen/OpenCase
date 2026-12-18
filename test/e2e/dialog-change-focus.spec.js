// A dialog panel that redraws on "change" keeps the next field's focus and add-row text (dialog-change-focus.js).
const { test, expect, openApp } = require("./helpers");

test("dialog redraw on change keeps focus on the next field and add-row text", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openDebtRelief(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Debt relief company fees" });
  await dialog.getByLabel("Creditor").fill("Bank Z");
  await dialog.getByLabel("Company").click();
  await page.keyboard.type("Relief Co");
  await page.keyboard.press("Tab");            // change on Company redraws the panel
  await page.keyboard.type("Debt");             // still lands in the Type select, not lost
  await dialog.getByLabel("Signed on").click();
  await expect(dialog.getByLabel("Signed on")).toBeFocused();
  await expect(dialog.getByLabel("Creditor")).toHaveValue("Bank Z");
  expect(await page.evaluate(() => DebtRelief.read(caseData).company)).toBe("Relief Co");
  await dialog.getByLabel("Fee in contract").click();
  await page.keyboard.type("15");
  await dialog.getByLabel("Canceled on").click();  // the click after a change isn't lost
  await expect(dialog.getByLabel("Canceled on")).toBeFocused();
  await expect.poll(() => page.evaluate(() => DebtRelief.read(caseData).feePct)).toBe(15);
});
