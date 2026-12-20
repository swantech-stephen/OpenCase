// Phone sweep (companion app): the phone picks photos and a texts export, sends only what's in the case's dates, and
// in SuperSuit the Search a phone subagents look through the batch; what the person ticks is added with a custody
// note saying the Phone sweep app sent it, and the batch leaves the inbox. The model is a stand-in.
const fs = require("fs");
const path = require("path");
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const JPG = fs.readFileSync(path.join(__dirname, "..", "fixtures", "exif-sample.jpg"));   // taken 2026-06-12
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const ms = s => new Date(s).getTime();
const SMS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<smses count="3">
  <sms protocol="0" address="+15551234567" date="${ms("2026-06-10T10:00:00")}" type="2" body="Did you get the deposit for the truck?" contact_name="Bob Roe" />
  <sms protocol="0" address="+15551234567" date="${ms("2026-06-10T10:05:00")}" type="1" body="Yes I got your $500 deposit" contact_name="Bob Roe" />
  <sms protocol="0" address="+15551234567" date="${ms("2026-06-10T10:06:00")}" type="1" body="Truck is yours Friday" contact_name="Bob Roe" />
</smses>`;

test("Phone sweep: the phone sends what's in the case's dates and the AI's picks become exhibits", async ({ page, browser }) => {
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    if (name === "phone_messages") return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ relevant: [{ from: 2, to: 2, reason: "Bob admits he got the $500 deposit.", strength: "strong" }] }) }]) });
    if (name === "phone_photos") return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ photos: [{ number: 1, relevant: true, reason: "Photo of the truck.", strength: "strong" }] }) }]) });
    return route.fallback();
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.caseInfo.plaintiff = "Ann Lee";
    caseData.caseInfo.defendant = "Bob Roe";
    caseData.timeline = [{ date: "2026-06-12", event: "Ann paid Bob a $500 deposit for the truck." }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.locator("#phoneAppsBtn").click();
  await page.locator("dialog[open]").last().locator(".pa-app-card[data-app='sweep'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator("#swFrom")).not.toHaveValue("");
  await expect(phone.locator("#swPeople")).toContainText("Bob Roe");
  await expect(phone.locator("#swSend")).toBeDisabled();
  // The JPEG is dated by its EXIF (in range); the PNG by the file's date, today, which is outside the case's dates
  await phone.locator("#swMedia").setInputFiles([
    { name: "truck.jpg", mimeType: "image/jpeg", buffer: JPG },
    { name: "today.png", mimeType: "image/png", buffer: PNG }
  ]);
  await expect(phone.locator("#swCount")).toContainText("2 photos and videos picked, 1 in the case's dates");
  await phone.locator("#swTexts").setInputFiles({ name: "sms-20260615.xml", mimeType: "text/xml", buffer: Buffer.from(SMS) });
  await expect(phone.locator("#swCount")).toContainText("1 texts export");
  if (process.env.SW_SHOT) await phone.screenshot({ path: process.env.SW_SHOT, fullPage: true });
  await phone.locator("#swSend").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(1);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(1);
  await expect(inbox.locator(".pa-item")).toContainText("2 files. The AI looks through");
  if (process.env.SW_SHOT2) await page.screenshot({ path: process.env.SW_SHOT2 });
  await inbox.getByRole("button", { name: "Look through it with the AI" }).click();

  const scope = page.locator(".app-dialog", { hasText: "What to search" });
  await expect(scope.locator(".phone-search-threads")).toContainText("Bob Roe");
  await expect(scope).toContainText("1 photo in range");
  await scope.getByRole("button", { name: "Search" }).click();

  const panel = page.locator("#phoneSearchPanel");
  await expect(panel).toContainText("Done: 2 searches", { timeout: 10_000 });
  await expect(panel.locator(".phone-search-item")).toContainText("Bob admits he got the $500 deposit");
  await expect(panel.locator(".phone-search-photo")).toContainText("truck.jpg");
  await panel.getByRole("button", { name: "Add 2 to the case" }).click();
  await expect(panel.getByRole("button", { name: /Add 0/ })).toBeDisabled({ timeout: 15_000 });

  const exhibits = await page.evaluate(() => CaseDocs.exhibits(caseData).map(e => ({ text: e.pages.map(p => p.rawText || "").join(" "), phone: e.phoneSource, relevance: e.relevance })));
  expect(exhibits).toHaveLength(2);
  expect(exhibits[0].text).toContain("Yes I got your $500 deposit");
  expect(exhibits[0].phone.where).toContain("Phone sweep app");
  expect(exhibits[1].relevance).toContain("Photo of the truck");
  expect(exhibits[1].phone.path).toBe("truck.jpg");
  // The batch was looked through and its finds added, so it leaves the inbox
  await expect.poll(async () => (await page.evaluate(() => fetchCompanionInbox())).items.length, { timeout: 10_000 }).toBe(0);
});
