// The case board, mock trial and phone upload have their own buttons on the workspace toolbar, not in a menu
const { test, expect, openApp } = require("./helpers");

test("case board, mock trial and phone upload are toolbar buttons of their own", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  const group = page.locator(".toolbar-featured");
  // Situations is the Everyday disputes pack's button: off on a new lawsuit until the pack is on
  await expect(group.getByRole("button", { name: /Situations/ })).toBeHidden();
  await page.evaluate(() => setPack("disputes", true));
  await expect(group.getByRole("button")).toHaveText(["Situations", "Testify", "Case board", "Mock trial", "Phone upload", "Phone apps"].map(t => new RegExp(t)));
  await expect(page.locator(".menu-list .menu-item", { hasText: /Case board|Mock trial|Add photos from phone/ })).toHaveCount(0);

  await group.getByRole("button", { name: /Case board/ }).click();
  await expect(page.locator("#caseBoard")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#caseBoard")).toBeHidden();

  await group.getByRole("button", { name: /Mock trial/ }).click();
  await expect(page.locator(".mock-trial")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".mock-trial")).toBeHidden();

  await group.getByRole("button", { name: /Phone upload/ }).click();
  await expect(page.locator("dialog[open] .phone-qr-code svg")).toBeVisible();
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  await page.setViewportSize({ width: 1400, height: 900 });
  await page.locator(".header-bar").screenshot({ path: "/tmp/claude-0/s/226956523828/scratchpad/toolbar.png" });
});
