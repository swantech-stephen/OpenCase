// Mileage (companion app): the phone offers the case's vehicles, a drive logged there becomes a trip in the vehicle
// log, and a vehicle typed on the phone that isn't in Equipment yet is added as one.
const { test, expect, openApp } = require("./helpers");

const linkFor = async page => {
  await page.locator("#phoneAppsBtn").click();
  await page.locator("dialog[open]").last().locator(".pa-app-card[data-app='mileage'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  return new URL(new URL(shown).pathname, page.url()).href;
};

test("Mileage: a drive logged on the phone goes to the vehicle log", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); Equipment.add(caseData, { name: "Ford F-150", kind: "vehicle" }); });
  const url = await linkFor(page);

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator("#miPick option")).toHaveText(["Ford F-150", "Another vehicle…"]);
  await expect(phone.locator("#miNameWrap")).toBeHidden();
  await phone.locator(".ml-choice", { hasText: "Odometer" }).click();
  await phone.locator("#miStart").fill("81,250");
  await phone.locator("#miEnd").fill("81,200");
  await phone.locator("#miSave").click();
  await expect(phone.locator("#miError")).toContainText("the end is the bigger number");
  await phone.locator("#miEnd").fill("81,292");
  await phone.locator("#miFrom").fill("Home");
  await phone.locator("#miTo").fill("Sale barn");
  await phone.locator("#miWhy").fill("Hauled cattle");
  await phone.locator("#miOn").fill("2026-03-03");
  await phone.locator("#miBiz").check();
  if (process.env.MI_SHOT) await phone.screenshot({ path: process.env.MI_SHOT, fullPage: true });
  await phone.locator("#miSave").click();
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await expect(phone.locator("#cpSent li")).toHaveCount(1);

  // A second drive in a vehicle not in Equipment yet
  await phone.locator("#miPick").selectOption("");
  await expect(phone.locator("#miNameWrap")).toBeVisible();
  await phone.locator("#miName").fill("Farm truck");
  await phone.locator(".ml-choice", { hasText: "Miles" }).click();
  await phone.locator("#miMiles").fill("12.5");
  await phone.locator("#miOn").fill("2026-03-04");
  await phone.locator("#miSave").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(2);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(2);
  await expect(inbox.locator(".pa-item").filter({ hasText: "Hauled" })).toContainText("42 miles in the Ford F-150, 2026-03-03, Home to Sale barn: Hauled cattle (for work)");
  if (process.env.MI_SHOT2) await inbox.screenshot({ path: process.env.MI_SHOT2 });
  for (let i = 0; i < 2; i++) await inbox.getByRole("button", { name: "Add to the vehicle log" }).first().click() && await page.waitForTimeout(300);

  await expect.poll(() => page.evaluate(() => (caseData.vehicleTrips || []).length)).toBe(2);
  const out = await page.evaluate(() => ({ trips: caseData.vehicleTrips, cars: VehicleLog.vehicles(caseData).map(v => v.name) }));
  expect(out.cars.sort()).toEqual(["Farm truck", "Ford F-150"]);
  const first = out.trips.find(t => t.on === "2026-03-03");
  expect(first).toMatchObject({ miles: 42, from: "Home", to: "Sale barn", business: true, purpose: "Hauled cattle" });
  expect(out.trips.find(t => t.on === "2026-03-04")).toMatchObject({ miles: 12.5, business: false });
});
