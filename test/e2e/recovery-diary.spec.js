// Recovery diary (#1161): a day written on the phone lands in the diary when accepted, a day added in the window
// shows up with the summary and chart, and an entry can be edited and removed.
const { test, expect, openApp } = require("./helpers");

test("Recovery diary: a day from the phone and a day from the window", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.locator("#phoneAppsBtn").click();
  await page.locator("dialog[open]").last().locator(".pa-app-card[data-app='diary'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await phone.locator("#rdSave").click();
  await expect(phone.locator("#rdError")).toContainText("Tap a pain number");
  await phone.locator(".rd-pain-n", { hasText: "7" }).click();
  await phone.locator("#rdSleep").fill("lots");
  await phone.locator("#rdSave").click();
  await expect(phone.locator("#rdError")).toContainText("hours of sleep");
  await phone.locator("#rdSleep").fill("4.5");
  await phone.locator("#rdOn").fill("2026-03-02");
  await phone.locator("#rdMissed").check();
  await phone.locator("#rdCouldnt").fill("Couldn't lift the feed bags");
  await phone.locator("#rdHelp").fill("My brother did the chores");
  await phone.locator("#rdCare").fill("Physical therapy");
  if (process.env.RD_SHOT) await phone.screenshot({ path: process.env.RD_SHOT, fullPage: true });
  await phone.locator("#rdSave").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(1);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await expect(phone.locator('input[name="rdPain"]:checked')).toHaveCount(0);
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toContainText("2026-03-02: pain 7/10, slept 4.5 h, missed work or school. Couldn't: Couldn't lift the feed bags Help: My brother did the chores Care: Physical therapy");
  await inbox.getByRole("button", { name: "Add to the recovery diary" }).click();
  await expect.poll(() => page.evaluate(() => RecoveryDiary.list(caseData).length)).toBe(1);
  expect(await page.evaluate(() => RecoveryDiary.list(caseData)[0])).toMatchObject({ on: "2026-03-02", pain: 7, sleep: 4.5, missed: true, source: "phone", help: "My brother did the chores" });
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  await page.evaluate(() => { openRecoveryDiary(); });
  const win = page.locator("dialog[open]").last();
  await win.locator(".rd-new summary").click();
  const form = win.locator(".rd-new .rd-form");
  await form.locator("[name=on]").fill("2026-03-12");
  await form.locator("[name=pain]").fill("3");
  await form.locator("[name=sleep]").fill("7");
  await form.locator("[name=couldnt]").fill("Still can't run");
  await form.getByRole("button", { name: "Add the day" }).click();
  await expect(win.locator(".rd-entry")).toHaveCount(2);
  await expect(win.locator(".rd-summary")).toContainText("2 days written down");
  await expect(win.locator(".rd-summary")).toContainText("The first week averaged 7 of 10 and the last week 3 of 10.");
  await expect(win.locator(".rd-chart circle")).toHaveCount(2);
  if (process.env.RD_SHOT2) await win.screenshot({ path: process.env.RD_SHOT2 });

  await win.locator(".rd-entry").first().getByRole("button", { name: "Edit" }).click();
  await win.locator(".rd-entry .rd-form [name=pain]").fill("2");
  await win.getByRole("button", { name: "Save changes" }).click();
  await expect(win.locator(".rd-entry").first()).toContainText("Pain 2/10");
  await win.locator(".rd-entry").first().getByRole("button", { name: "Remove" }).click();
  await page.locator("dialog[open]").last().getByRole("button", { name: "Remove" }).click();
  await expect(win.locator(".rd-entry")).toHaveCount(1);
  expect(await page.evaluate(() => RecoveryDiary.list(caseData).map(e => e.on))).toEqual(["2026-03-02"]);
});

test("Recovery diary: draft a declaration from it (#1167)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    RecoveryDiary.add(caseData, { on: "2026-03-01", pain: 8, sleep: 4, couldnt: "Couldn't drive" });
    RecoveryDiary.add(caseData, { on: "2026-03-02", pain: 6, help: "My sister cooked" });
  });
  await page.evaluate(() => { openRecoveryDiary(); });
  await page.locator("dialog[open]").last().getByRole("button", { name: "Draft a declaration" }).click();
  const dlg = page.locator("dialog[open]").last();
  await dlg.locator("[name=name]").fill("Sam Rivers");
  await dlg.locator("[name=part][value=sleep]").uncheck();
  if (process.env.RD_SHOT3) await dlg.screenshot({ path: process.env.RD_SHOT3 });
  await dlg.getByRole("button", { name: "Make the draft" }).click();
  await expect.poll(() => page.evaluate(() => (caseData.drafts || []).filter(d => d.type === "recovery_declaration").length)).toBe(1);
  const html = await page.evaluate(() => caseData.drafts.find(d => d.type === "recovery_declaration").html);
  expect(html).toContain("My name is Sam Rivers");
  expect(html).toContain('"My sister cooked" (Diary: Mar 2, 2026.)');
  expect(html).not.toContain("slept");
});
