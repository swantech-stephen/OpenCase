// Home inventory phone app (#1191): rooms from the case reach the phone; items with photos sent from the phone land
// in Home inventory with their photos as evidence; totals by room on the phone.
const { test, expect, openApp } = require("./helpers");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const PNG2 = Buffer.concat([PNG, Buffer.from([0])]);

test("Home inventory: items photographed on the phone land in Home inventory", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); HomeInventory.addItem(caseData, { room: "Sunroom", what: "Wicker chair" }); saveCaseState(); });
  await page.locator("#phoneAppsBtn").click();
  await page.locator("dialog[open]").last().locator(".pa-app-card[data-app='inventory'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  // The case's own room came with the app's settings
  await expect(phone.locator("#hvRooms .ex-choice", { hasText: "Sunroom" })).toBeVisible();

  await phone.locator("#hvRooms .ex-choice", { hasText: "Kitchen" }).click();
  await phone.locator("#hvSave").click();
  await expect(phone.locator("#hvError")).toContainText("Say what the item is");
  await phone.locator("#hvWhat").fill("Stand mixer");
  await phone.locator("#hvBrand").fill("KitchenAid");
  await phone.locator("#hvBought").fill("2023-05");
  await phone.locator("#hvPrice").fill("abc");
  await phone.locator("#hvSave").click();
  await expect(phone.locator("#hvError")).toContainText("should be a number");
  await phone.locator("#hvPrice").fill("349.99");
  await phone.locator('[data-kind="item"]').setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await phone.locator('[data-kind="label"]').setInputFiles({ name: "b.png", mimeType: "image/png", buffer: PNG2 });
  await expect(phone.locator("#hvCount")).toHaveText("2 photos attached ✓");
  await expect(phone.locator('[data-hv-shot="item"]')).toHaveClass(/is-done/);
  if (process.env.HV_SHOT) await phone.screenshot({ path: process.env.HV_SHOT, fullPage: true });
  await phone.locator("#hvSave").click();
  await expect(phone.locator("#hvSent li")).toHaveCount(1);

  // A new room, two of something
  await phone.locator("#hvRoomName").fill("Attic");
  await phone.locator("#hvRoomAdd").click();
  await expect(phone.locator('#hvRooms input[value="Attic"]')).toBeChecked();
  await phone.locator("#hvWhat").fill("Box fan");
  await phone.locator("#hvQty").fill("2");
  await phone.locator("#hvPrice").fill("30");
  await phone.locator("#hvSave").click();
  await expect(phone.locator("#hvTotal")).toContainText("Attic: 2 items, $60.00 · All rooms: 3, $409.99");
  // the phone's own list of what was sent keeps both items, each with its name (the app's room totals once shared
  // its storage key and wiped it)
  await expect(phone.locator("#cpSent li").first()).toContainText("Attic: 2 × Box fan");
  await expect(phone.locator("#cpSent li").nth(1)).toContainText("Kitchen: Stand mixer");
  await expect.poll(() => phone.locator("#cpSent li").allTextContents(), { message: "what the phone lists as sent" }).toHaveLength(2);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  if (process.env.HV_SHOT2) await phone.screenshot({ path: process.env.HV_SHOT2, fullPage: true });
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(2);
  await expect(inbox).toContainText("Kitchen: Stand mixer, KitchenAid, bought 2023-05-01, $349.99");
  await expect(inbox).toContainText("Attic: 2 × Box fan, $30.00 each");
  for (const what of ["Stand mixer", "Box fan"]) await inbox.locator(".pa-item", { hasText: what }).getByRole("button", { name: "Add to Home inventory" }).click();
  await expect.poll(() => page.evaluate(() => HomeInventory.read(caseData).items.length)).toBe(3);
  const items = await page.evaluate(() => HomeInventory.read(caseData).items);
  const mixer = items.find(x => x.what === "Stand mixer");
  expect(mixer).toMatchObject({ room: "Kitchen", brand: "KitchenAid", boughtOn: "2023-05-01", price: 34999, qty: 1, source: "phone" });
  expect(mixer.exhibitUid).toBeTruthy();
  expect(mixer.photos).toHaveLength(1);
  expect(items.find(x => x.what === "Box fan")).toMatchObject({ room: "Attic", qty: 2, price: 3000 });
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => (x.tags || []).includes(HomeInventory.TAG)).length)).toBe(2);

  await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); openHomeInventory(); });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".hi-proof").first()).toContainText("+1 photo");
  await expect(dlg.locator(".hi-phone")).toHaveCount(2);
  if (process.env.HV_SHOT3) await dlg.screenshot({ path: process.env.HV_SHOT3 });
});
