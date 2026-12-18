// Enter in a panel (#1028): Enter in an add row adds the item; Enter in other fields saves and keeps the panel open.
const { test, expect, openApp } = require("./helpers");

test("Enter adds add-row items and doesn't close the panel", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openDebtRelief(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Debt relief company fees" });
  await dialog.getByLabel("Company").fill("Relief Co");
  await dialog.getByLabel("Company").press("Enter");
  await expect(dialog).toBeVisible();
  await expect.poll(() => page.evaluate(() => DebtRelief.read(caseData).company)).toBe("Relief Co");
  // Keyboard only: two debts
  await dialog.locator("#drfCreditor").click();
  for (const [c, a] of [["Bank A", "1000"], ["Bank B", "2500"]]) {
    await page.keyboard.type(c); await page.keyboard.press("Tab"); await page.keyboard.type(a); await page.keyboard.press("Enter");
    await expect(dialog.locator("#drfCreditor")).toBeFocused();
  }
  await expect(dialog.locator(".drf-list").first()).toContainText("D2 Bank B: $2,500.00");
  await expect(dialog).toBeVisible();

  // A second panel
  await page.evaluate(() => { document.querySelector("dialog.app-dialog [value=close]").click(); });
  await page.evaluate(() => { openPackageClaim(); });
  const pk = page.locator("dialog.app-dialog", { hasText: "Lost or damaged package" });
  await pk.getByLabel("Tracking number").fill("1Z1");
  await pk.getByLabel("Tracking number").press("Enter");
  await expect(pk.locator(".pkg-list")).toContainText("1Z1");
  await expect(pk.getByLabel("Tracking number")).toHaveValue("");

  // A dialog with OK and Cancel still submits on Enter
  const v = page.evaluate(() => { const i = document.createElement("input"); i.id = "probeIn"; return openDialog({ title: "Name it", content: i, actions: [{ label: "OK", value: "ok" }, { label: "Cancel", value: "cancel" }] }); });
  await page.locator("#probeIn").press("Enter");
  expect(await v).toBe("ok");
});
