// Exchange log (#1173): the phone says whose time by the parents' names; an exchange logged there becomes an entry in
// the parenting time log, with its photo as evidence and the phone's time kept.
const { test, expect, openApp } = require("./helpers");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test("Exchange log: a late exchange on the phone goes to the parenting time log", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.partyRole = "PLAINTIFF"; caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jane Roe", defendant: "John Roe" }; saveCaseState(); });
  await page.locator("#phoneAppsBtn").click();
  await page.locator("dialog[open]").last().locator(".pa-app-card[data-app='exchange'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator(".ex-who .ex-choice").first()).toHaveText("John Roe's time");
  await phone.locator("#exSave").click();
  await expect(phone.locator("#exError")).toContainText("Tap what happened");
  await expect(phone.locator("#exLateWrap")).toBeHidden();
  await phone.locator(".ex-choice", { hasText: "Late" }).click();
  await expect(phone.locator("#exLateWrap")).toBeVisible();
  await phone.locator("#exLate").fill("40");
  await phone.locator("#exOn").fill("2026-02-06");
  await phone.locator("#exTime").fill("17:45");
  await phone.locator("#exHand").fill("His mother dropped off");
  await phone.locator("#exNote").fill("Texted at 5:40 that he was running late");
  await phone.locator("#exPhoto").setInputFiles({ name: "lot.png", mimeType: "image/png", buffer: PNG });
  await expect(phone.locator("#exCount")).toHaveText("1 photo attached ✓");
  if (process.env.EX_SHOT) await phone.screenshot({ path: process.env.EX_SHOT, fullPage: true });
  await phone.locator("#exSave").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(1);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await expect(phone.locator("#exTime")).not.toHaveValue("17:45");
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(1);
  await expect(inbox.locator(".pa-item")).toContainText("2026-02-06 17:45: John Roe's time, late (40 min). Hand-off: His mother dropped off");
  if (process.env.EX_SHOT2) await inbox.screenshot({ path: process.env.EX_SHOT2 });
  await inbox.getByRole("button", { name: "Add to the parenting time log" }).click();
  await expect.poll(() => page.evaluate(() => ParentingPlan.read(caseData).log.length)).toBe(1);
  const entry = await page.evaluate(() => ParentingPlan.read(caseData).log[0]);
  expect(entry).toMatchObject({ on: "2026-02-06", time: "17:45", who: "them", outcome: "late", minutesLate: 40, handoff: "His mother dropped off", source: "phone", note: "Texted at 5:40 that he was running late" });
  expect(entry.photos).toHaveLength(1);
  const ex = await page.evaluate(() => CaseDocs.exhibits(caseData).map(x => x.userDescription).join("|"));
  expect(ex).toContain("Photo from the parenting-time exchange, 2026-02-06 17:45.");

  // The parenting plan window shows it, marked as logged on the phone
  await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); openParentingPlan(); });
  const pp = page.locator("dialog[open]").last();
  await expect(pp.locator(".pp-log li").first()).toContainText("2026-02-06 17:45");
  await expect(pp.locator(".pp-log li .pp-phone")).toHaveCount(1);
  await expect(pp.locator(".pp-log li").first()).toContainText("hand-off: His mother dropped off");
});
