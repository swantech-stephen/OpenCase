// Work hours clock (#1175): taps on the phone become punches in the time log; the time log totals the week, drafts a
// time sheet and copies the hours into Unpaid wages.
const { test, expect, openApp } = require("./helpers");

test("Work hours: clock in, break, back and out on the phone go to the time log", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); saveCaseState(); });
  await page.locator("#phoneAppsBtn").click();
  await page.locator("dialog[open]").last().locator(".pa-app-card[data-app='clock'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.clock.install({ time: new Date("2026-03-02T08:00:00") });
  await phone.goto(url);
  await expect(phone.locator("#ckStatus")).toHaveText("Not clocked in");
  await expect(phone.locator("#ckButtons button")).toHaveText(["Clock in"]);
  await phone.locator("#ckJob").fill("North field");
  await phone.getByRole("button", { name: "Clock in" }).click();
  await expect(phone.locator("#ckStatus")).toHaveText("Clocked in since 8:00 am");
  await expect(phone.locator("#ckButtons button")).toHaveText(["Break", "Clock out"]);
  await phone.clock.setFixedTime(new Date("2026-03-02T12:00:00"));
  await phone.getByRole("button", { name: "Break" }).click();
  await expect(phone.locator("#ckStatus")).toHaveText("On break since 12:00 pm");
  await phone.clock.setFixedTime(new Date("2026-03-02T12:30:00"));
  await phone.getByRole("button", { name: "Back from break" }).click();
  await phone.clock.setFixedTime(new Date("2026-03-02T17:15:00"));
  await phone.locator("#ckNote").fill("Stayed late to load the truck");
  await phone.getByRole("button", { name: "Clock out" }).click();
  await expect(phone.locator("#ckStatus")).toHaveText("Not clocked in");
  await expect(phone.locator("#ckToday")).toHaveText("8h 45m");
  await expect(phone.locator("#ckList li")).toHaveCount(4);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  if (process.env.CK_SHOT) await phone.screenshot({ path: process.env.CK_SHOT, fullPage: true });
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(4);
  await expect(inbox.locator(".pa-item").filter({ hasText: "Clock in 2026-03-02 at 08:00 (North field)" })).toHaveCount(1);
  for (let i = 0; i < 4; i++) await inbox.getByRole("button", { name: "Add to the time log" }).first().click();
  await expect.poll(() => page.evaluate(() => WorkClock.read(caseData).punches.length)).toBe(4);
  const p = await page.evaluate(() => WorkClock.read(caseData).punches);
  expect(p.map(x => x.punch)).toEqual(["in", "break", "back", "out"]);
  expect(p[3]).toMatchObject({ at: "2026-03-02T17:15", source: "phone", note: "Stayed late to load the truck" });

  // Type four more long shifts; the week goes over 40, the sheet and Unpaid wages follow
  await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); openWorkClock(); });
  const wc = page.locator("dialog[open]").last();
  for (const d of ["03", "04", "05", "06"]) {
    await wc.locator('[data-wcl-new="day"]').fill(`2026-03-${d}`);
    await wc.locator('[data-wcl-new="start"]').fill("07:00");
    await wc.locator('[data-wcl-new="end"]').fill("18:00");
    await wc.locator('[data-wcl-new="breakMinutes"]').fill("30");
    await wc.getByRole("button", { name: "Add the shift" }).click();
  }
  await expect(wc.locator(".wcl-sum")).toContainText("50.75 hours");
  await expect(wc.locator(".wcl-sum .wcl-over")).toHaveText("1 week over 40");
  await expect(wc.locator(".wcl-table tr.is-over td").nth(2)).toHaveText("50.75");
  await wc.locator(".wcl-days summary").click();
  await expect(wc.locator(".wcl-phone")).toHaveCount(4);
  if (process.env.CK_SHOT2) await wc.screenshot({ path: process.env.CK_SHOT2 });
  await wc.getByRole("button", { name: "Copy weekly hours to Unpaid wages" }).click();
  expect(await page.evaluate(() => caseData.wageClaim.weeks.map(w => [w.weekOf, w.hours]))).toEqual([["2026-03-01", 50.75]]);
  await wc.getByRole("button", { name: "Draft the time sheet" }).click();
  const html = await page.evaluate(() => caseData.drafts[0].content || caseData.drafts[0].html || "");
  expect(html).toContain("TIME SHEET");
  expect(html).toContain("Clock out 5:15 pm ⏱");
});
