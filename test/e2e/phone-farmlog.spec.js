// Farm log (#1181): a spray, an animal treatment and damage on a new field, logged on the phone, go to Fields and
// animals (the spray to Pesticide records too); the Season tab shows the year by field.
const { test, expect, openApp } = require("./helpers");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test("Farm log: field work and a treatment from the phone land in Fields and animals", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    const f = FarmLogs.addField(caseData, { name: "North 40", acres: "40" }).field;
    FarmLogs.logField(caseData, { fieldId: f.id, date: "2026-04-20", what: "planted", crop: "Corn" });
    FarmLogs.logField(caseData, { fieldId: f.id, date: "2025-05-01", what: "applied", product: "Atrazine 4L", epaReg: "100-497" });
    FarmLogs.addAnimal(caseData, { tag: "12", species: "cattle" });
    FarmLogs.addAnimal(caseData, { tag: "14", species: "cattle" });
    saveCaseState();
  });
  await page.locator("#phoneAppsBtn").click();
  await page.locator("dialog[open]").last().locator(".pa-app-card[data-app='farmlog'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator("#fmForm")).toBeHidden();
  await phone.locator(".fm-kinds .ex-choice", { hasText: "Spray" }).click();
  await expect(phone.locator("#fmPick option")).toHaveCount(2);
  await expect(phone.locator("#fmPick")).toHaveValue(/^fld-/);
  await expect(phone.locator("#fmWeatherPart")).toBeVisible();
  await phone.locator("#fmCrop").fill("Corn");
  await phone.locator("#fmProduct").fill("Atrazine 4L");
  await phone.locator("#fmProduct").dispatchEvent("change");
  await expect(phone.locator("#fmEpa")).toHaveValue("100-497");
  await phone.locator("#fmRate").fill("1 qt/ac");
  await phone.locator("#fmAmount").fill("40 qt");
  await phone.locator("#fmWind").fill("5 mph SW");
  await phone.locator("#fmOn").fill("2026-05-15");
  await phone.locator("#fmTime").fill("07:30");
  await phone.locator("#fmShot").setInputFiles({ name: "tank.png", mimeType: "image/png", buffer: PNG });
  if (process.env.FM_SHOT) await phone.screenshot({ path: process.env.FM_SHOT, fullPage: true });
  await phone.locator("#fmSave").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(1);
  await expect(phone.locator("#fmCrop")).toHaveValue("Corn");

  await phone.locator(".fm-kinds .ex-choice", { hasText: "Animal treatment" }).click();
  await expect(phone.locator("#fmGroup")).toHaveValue("cattle");
  await expect(phone.locator("#fmFieldPart")).toBeHidden();
  await phone.locator("#fmSave").click();
  await expect(phone.locator("#fmError")).toContainText("Name the product given");
  await phone.locator("#fmProduct").fill("LA-200");
  await phone.locator("#fmDose").fill("10 mL");
  await phone.locator("#fmMeat").fill("28");
  await phone.locator("#fmOn").fill("2026-05-16");
  if (process.env.FM_SHOT2) await phone.screenshot({ path: process.env.FM_SHOT2, fullPage: true });
  await phone.locator("#fmSave").click();

  await phone.locator(".fm-kinds .ex-choice", { hasText: "Damage" }).click();
  await phone.locator("#fmPick").selectOption("");
  await expect(phone.locator("#fmNameWrap")).toBeVisible();
  await phone.locator("#fmName").fill("Back pasture");
  await phone.locator("#fmOn").fill("2026-06-02");
  await phone.locator("#fmSave").click();
  await expect(phone.locator("#fmError")).toContainText("Say what happened");
  await phone.locator("#fmShot").setInputFiles({ name: "hail.png", mimeType: "image/png", buffer: Buffer.concat([PNG, Buffer.from("hail")]) });
  await phone.locator("#fmNote").fill("Hail flattened the fence line");
  await phone.locator("#fmSave").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(3);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(3);
  await expect(inbox).toContainText("2026-05-15 07:30: Spray, North 40 (Corn, Atrazine 4L, total 40 qt, rate 1 qt/ac)");
  await expect(inbox).toContainText("2026-05-16");
  await expect(inbox).toContainText("Animal treatment, all cattle (LA-200, dose 10 mL, meat withdrawal 28 days)");
  for (const text of ["Spray, North 40", "Animal treatment", "Damage, Back pasture"]) {
    await inbox.locator(".pa-item", { hasText: text }).getByRole("button", { name: "Add to Fields and animals" }).click();
    await expect(inbox.locator(".pa-item", { hasText: text })).toHaveCount(0);
  }
  await expect.poll(() => page.evaluate(() => FarmLogs.state(caseData).fieldLog.length)).toBe(4);
  await expect.poll(() => page.evaluate(() => FarmLogs.state(caseData).treatments.length)).toBe(1);
  const got = await page.evaluate(() => ({ log: FarmLogs.entries(caseData, { from: "2026-05-01" }), fields: FarmLogs.state(caseData).fields.map(f => f.name), tx: FarmLogs.state(caseData).treatments[0], pest: PesticideRecords.read(caseData).applications }));
  expect(got.fields).toEqual(["North 40", "Back pasture"]);
  expect(got.log[0]).toMatchObject({ date: "2026-05-15", what: "applied", crop: "Corn", product: "Atrazine 4L", epaReg: "100-497", amount: "40 qt", rate: "1 qt/ac", area: 40, source: "phone" });
  expect(got.log[0].photos).toHaveLength(1);
  expect(got.log[1]).toMatchObject({ date: "2026-06-02", what: "damage", notes: "Hail flattened the fence line", source: "phone" });
  expect(got.tx).toMatchObject({ date: "2026-05-16", product: "LA-200", dose: "10 mL", meatDays: 28, source: "phone" });
  expect(got.tx.animalIds).toHaveLength(2);
  expect(got.pest).toHaveLength(1);
  expect(got.pest[0]).toMatchObject({ on: "2026-05-15", time: "07:30", product: "Atrazine 4L", epaReg: "100-497", total: "40 qt", acres: 40, wind: "5 mph SW" });

  await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); openFarmLogs("season"); });
  const dlg = page.locator("dialog[open]").last();
  await dlg.locator("[data-fl-year]").selectOption("2026");
  const north = dlg.locator(".fl-season", { hasText: "North 40" });
  await expect(north.locator(".fl-season-sum")).toContainText("Corn · planted");
  await expect(north.locator(".fl-season-sum")).toContainText("1 application");
  await expect(north.locator(".fl-season-list li")).toHaveCount(2);
  await expect(dlg.locator(".fl-season", { hasText: "Back pasture" })).toContainText("Damage (weather, pests, animals)");
  if (process.env.FM_SHOT3) await dlg.screenshot({ path: process.env.FM_SHOT3 });
  const dl = page.waitForEvent("download");
  await dlg.locator("[data-fl-season-csv]").click();
  expect((await dl).suggestedFilename()).toBe("field-season-2026.csv");
});
