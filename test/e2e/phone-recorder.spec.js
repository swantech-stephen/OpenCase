// Recorder (#1140): before first use the phone shows the case's state's general recording rule; a recording made
// with no signal is fingerprinted on the phone, waits, sends when the signal is back, and arrives with a fingerprint
// that matches the file, which the inbox and the chain of custody show.
const { test, expect, openApp } = require("./helpers");
const crypto = require("crypto");

test("Recorder: a recording made offline arrives with a fingerprint that matches the file", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.caseInfo.jurisdiction = "CA"; });
  await page.locator("#phoneAppsBtn").click();
  const dlg = page.locator("dialog[open]").last();
  await dlg.locator(".pa-app-card[data-app='recorder'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator("#rcNotice")).toBeVisible();
  await expect(phone.locator("#rcRule")).toContainText("In California, the law is generally read to need the consent of everyone");
  await expect(phone.locator("#rcGeneral")).toContainText("not advice about your situation");
  if (process.env.RC_SHOT) await phone.screenshot({ path: process.env.RC_SHOT });
  await phone.getByRole("button", { name: "I understand" }).click();
  await expect(phone.locator("#rcMain")).toBeVisible();
  await phone.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
  await phone.reload();
  await phone.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15_000 });
  await expect(phone.locator("#rcMain")).toBeVisible();   // the note is shown once
  await expect(phone.locator("#rcLive")).toBeHidden();

  // With no signal: the phone's recorder hands back a file (here a stand-in), fingerprinted on the phone
  const audio = crypto.randomBytes(200_000);
  const want = crypto.createHash("sha256").update(audio).digest("hex");
  await phoneCtx.setOffline(true);
  await phone.reload();
  await phone.locator("#rcTitle").fill("Landlord at the door");
  await phone.setInputFiles("#rcPick", [{ name: "Recording 12.m4a", mimeType: "audio/mp4", buffer: audio }]);
  await expect(phone.locator("#rcPrint")).toContainText(want);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(1);
  if (process.env.RC_SHOT2) await phone.screenshot({ path: process.env.RC_SHOT2 });
  await phoneCtx.setOffline(false);
  await phone.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toContainText("fingerprint matches what the phone took ✓");
  await inbox.getByRole("button", { name: "Add the recording as evidence" }).click();
  await expect.poll(() => page.evaluate(() => CaseDocs.exhibits(caseData).length), { timeout: 20_000 }).toBe(1);
  const src = await page.evaluate(() => CaseDocs.exhibits(caseData)[0].companionSource);
  expect(src).toMatchObject({ app: "recorder", phoneSha256: want, matches: true });
  expect(src.files[0].sha256).toBe(want);
  const steps = await page.evaluate(() => Custody.events(caseData, CaseDocs.exhibits(caseData)[0]).map(e => `${e.what} ${e.detail || ""}`));
  expect(steps.join("\n")).toContain("Fingerprinted on the phone when the recording stopped the file received matches it");
});
