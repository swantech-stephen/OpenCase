// Call notes (#1179): notes written on the phone after a call become a phone call in Correspondence, with what was
// promised; the call list drafts from there.
const { test, expect, openApp } = require("./helpers");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test("Call notes: a call written on the phone goes to Correspondence with its promise", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); saveCaseState(); });
  await page.locator("#phoneAppsBtn").click();
  await page.locator("dialog[open]").last().locator(".pa-app-card[data-app='calls'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await phone.locator("#clSave").click();
  await expect(phone.locator("#clError")).toContainText("Write what was said");
  await phone.locator("#clNote").fill("She said the check was mailed on the 3rd. I asked for the tracking number.");
  await phone.locator("#clSave").click();
  await expect(phone.locator("#clError")).toContainText("Who was it");
  await phone.locator("#clWith").fill("Dana at Acme Insurance");
  await phone.locator("#clPhone").fill("555-010-2233");
  await phone.locator("#clOn").fill("2026-03-02");
  await phone.locator("#clTime").fill("14:05");
  await phone.locator("#clMin").fill("12");
  await expect(phone.locator("#clByWrap")).toBeHidden();
  await phone.locator("#clProm").fill("Call back with the tracking number");
  await expect(phone.locator("#clByWrap")).toBeVisible();
  await phone.locator("#clBy").fill("2026-03-05");
  await phone.locator("#clShot").setInputFiles({ name: "log.png", mimeType: "image/png", buffer: PNG });
  await expect(phone.locator("#clCount")).toHaveText("1 screenshot attached ✓");
  if (process.env.CL_SHOT) await phone.screenshot({ path: process.env.CL_SHOT, fullPage: true });
  await phone.locator("#clSave").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(1);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await expect(phone.locator("#clNote")).toHaveValue("");
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(1);
  await expect(inbox.locator(".pa-item")).toContainText("2026-03-02 14:05: Dana at Acme Insurance called me, about 12 min. Promised: Call back with the tracking number by 2026-03-05");
  await inbox.getByRole("button", { name: "Add to Correspondence" }).click();
  await expect.poll(() => page.evaluate(() => (caseData.correspondence || []).length)).toBe(1);
  const e = await page.evaluate(() => caseData.correspondence[0]);
  expect(e).toMatchObject({ date: "2026-03-02", type: "received", method: "Phone call", with: "Dana at Acme Insurance", time: "14:05", minutes: 12, phone: "555-010-2233",
    promised: "Call back with the tracking number", followUp: "2026-03-05", source: "phone", summary: "She said the check was mailed on the 3rd. I asked for the tracking number." });
  expect(e.photos).toHaveLength(1);
  expect(e.record).toBe(e.photos[0]);
  // What was written about the call is a Testify note too (#1428), with the screenshot and the app it came from
  const note = await page.evaluate(() => caseData.testify[0]);
  expect(note).toMatchObject({ text: "Call notes: She said the check was mailed on the 3rd. I asked for the tracking number.", source: "phone", ref: "Call notes", files: e.photos });
  expect(note.sha256).toMatch(/^[0-9a-f]{64}$/);

  await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); openCorrespondence(); });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".corr-promises")).toContainText('promised "Call back with the tracking number" by 2026-03-05');
  await expect(dlg.locator(".corr-entry")).toContainText("14:05 · about 12 min");
  await expect(dlg.locator(".corr-entry .corr-from-phone")).toHaveText("Call notes");
  if (process.env.CL_SHOT2) await dlg.screenshot({ path: process.env.CL_SHOT2 });
  await dlg.locator("[data-calls-with]").fill("acme");
  await dlg.getByRole("button", { name: "Draft a list of calls" }).click();
  const html = await page.evaluate(() => caseData.drafts[0].content || caseData.drafts[0].html || "");
  expect(html).toContain("PHONE CALLS WITH ACME");
  expect(html).toContain("They called");
});
