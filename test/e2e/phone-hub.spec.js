// One link for all the phone apps (#1162): the home shows the ticked apps, an app opened from it saves and sends and
// has a way back, and an app turned on later shows up on the home the next time it's opened with signal.
const { test, expect, openApp } = require("./helpers");

test("Phone apps home: one link, a menu, and an app added after install", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.locator("#phoneAppsBtn").click();
  const win = page.locator("dialog[open]").last();
  const hub = win.locator(".pa-hub");
  await expect(hub.locator('input[name="paHubNew"]')).not.toHaveCount(0);
  for (const box of await hub.locator('input[name="paHubNew"]').all()) await box.uncheck();
  await hub.locator('input[name="paHubNew"][value="quicklog"]').check();
  await hub.locator('input[name="paHubNew"][value="receipts"]').check();
  await hub.getByRole("button", { name: "Add to my phone" }).click();
  const shown = (await hub.locator(".phone-qr-url").textContent()).trim();
  expect(shown).toMatch(/\/a\/hub\/[0-9a-f]{40}\/$/);
  await expect(hub.locator(".pa-phones li")).toContainText("Quick log, Receipts");
  if (process.env.HUB_SHOT) await win.screenshot({ path: process.env.HUB_SHOT });
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator(".hub-app .hub-name")).toHaveText(["Quick log", "Receipts"]);
  if (process.env.HUB_SHOT2) await phone.screenshot({ path: process.env.HUB_SHOT2, fullPage: true });
  await phone.locator(".hub-app", { hasText: "Receipts" }).click();
  await expect(phone.locator(".cp-home")).toHaveText("← All apps");
  await phone.locator("#rcAmount").fill("12.50");
  await phone.locator("#rcSave").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(1);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phone.locator(".cp-home").click();
  await expect(phone.locator(".hub-app")).toHaveCount(2);

  // Turn on Mileage and take off Quick log in SuperSuit; the home shows it the next time it opens
  await hub.locator(".pa-hub-edit").click();
  await hub.locator('input[name="paHubEdit"][value="mileage"]').check();
  await hub.locator('input[name="paHubEdit"][value="quicklog"]').uncheck();
  await hub.getByRole("button", { name: "Save apps" }).click();
  await expect(hub.locator(".pa-phones li")).toContainText("Receipts, Mileage");
  await phone.reload();
  await expect(phone.locator(".hub-app .hub-name")).toHaveText(["Receipts", "Mileage"]);
  await phone.locator(".hub-app", { hasText: "Mileage" }).click();
  await expect(phone.locator("#miSave")).toBeVisible();
  await phoneCtx.close();

  // What the Receipts app sent is waiting in the inbox
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  await expect(page.locator("dialog[open]").last().locator(".pa-item")).toHaveCount(1);
});
