// Quick log (#1139): buttons set in SuperSuit show on the phone; a tap with no signal waits on the phone, sends when
// it's back, and accepted it's a Testify note with the time it was tapped and where the phone was.
const { test, expect, openApp } = require("./helpers");

test("Quick log: a tap with no signal later shows in Testify with its time and place", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.locator("#phoneAppsBtn").click();
  const dlg = page.locator("dialog[open]").last();
  const card = dlg.locator(".pa-app-card[data-app='quicklog']");
  await card.locator("#paQuickButtons").fill("No heat this morning\nThey didn't show for the exchange");
  await card.getByRole("button", { name: /Save buttons/ }).click();
  await card.locator(".pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;
  if (process.env.QL_SHOT2) await dlg.screenshot({ path: process.env.QL_SHOT2 });

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 }, permissions: ["geolocation"], geolocation: { latitude: 33.749, longitude: -84.388, accuracy: 15 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator(".ql-button")).toHaveCount(2);
  await expect(phone.locator(".ql-button").first()).toContainText("No heat this morning");
  await phone.locator("#cpWhere").check();
  await phone.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
  await phone.reload();
  await phone.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15_000 });

  // No signal: the app opens from its saved copy with the same buttons, and the tap waits
  await phoneCtx.setOffline(true);
  await phone.reload();
  await expect(phone.locator(".ql-button")).toHaveCount(2);
  await phone.locator("#qlExtra summary").click();
  await phone.locator("#qlText").fill("58 degrees inside");
  await phone.locator(".ql-button").first().click();
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(1);
  await expect(phone.locator(".ql-button").first()).toContainText("1 time since");
  await phone.locator(".ql-button").first().click();
  await expect(phone.locator(".ql-button").first()).toContainText("2 times since");
  if (process.env.QL_SHOT) await phone.screenshot({ path: process.env.QL_SHOT });
  await phoneCtx.setOffline(false);
  await phone.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(2);
  await inbox.getByRole("button", { name: /Add all 2/ }).click();
  await expect.poll(() => page.evaluate(() => (caseData.testify || []).length)).toBe(2);
  expect(await page.evaluate(() => caseData.journal)).toBeUndefined();
  const j = await page.evaluate(() => caseData.testify);
  expect(j[0].text).toBe("No heat this morning: 58 degrees inside");
  expect(j[1].text).toBe("No heat this morning");
  expect(j[0]).toMatchObject({ source: "phone", where: "33.749, -84.388 (within 15 m)" });
  expect(j[0].at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
  expect(j[0].sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(j[0].companionSource).toMatchObject({ app: "quicklog" });
  expect(await page.evaluate(() => caseData.quickLogButtons)).toEqual(["No heat this morning", "They didn't show for the exchange"]);
});
