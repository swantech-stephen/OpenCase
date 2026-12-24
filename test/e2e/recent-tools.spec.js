// Recently used tools come first: in the empty command palette and as one-click buttons in Situations
const { test, expect, openApp } = require("./helpers");

test("a tool opened from Situations or a menu is listed first next time", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { localStorage.removeItem(RECENT_TOOLS_KEY); startEmptyCase(); renderAll(); });

  await page.evaluate(() => setPack("disputes", true));   // off on a new lawsuit until turned on (packs.spec.js)
  await page.locator("#situationsBtn").click();
  await page.locator("#situationSearch").fill("towed");
  await page.locator("#situationLibrary .slib-item:visible").first().click();
  await expect(page.locator("dialog.app-dialog[open]")).toContainText("Towed car");
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  await page.locator("details.menu summary", { hasText: "Evidence" }).click();
  await page.locator("details.menu[open]").getByRole("button", { name: /^Find contradictions/ }).click();
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  expect(await page.evaluate(() => recentToolLabels())).toEqual(["Find contradictions", "Towed car", "Situations"]);

  // The empty palette starts with them, newest first
  await page.keyboard.press("Control+k");
  const items = page.locator(".command-palette-item");
  await expect(items.nth(0)).toContainText("Find contradictions");
  await expect(items.nth(0)).toContainText("Recent");
  await expect(items.nth(1)).toContainText("Towed car");
  await page.keyboard.press("Escape");

  // Situations offers the situation tools opened lately; one click opens it again
  await page.evaluate(() => setPack("disputes", true));   // off on a new lawsuit until turned on (packs.spec.js)
  await page.locator("#situationsBtn").click();
  const again = page.locator("#situationLibrary .slib-recent");
  await expect(again).toHaveText(["Towed car"]);
  await again.click();
  await expect(page.locator("#situationLibrary")).toBeHidden();
  await expect(page.locator("dialog.app-dialog[open]")).toContainText("Towed car");
});
