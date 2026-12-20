// Phone reminders (#1169): turned on from the Phone apps home, a reminder reaches a stand-in push service encrypted
// for that phone, the test button works, and turning it off stops it. The phone's push subscription is a stand-in
// (headless Chromium has no push service); everything from SuperSuit's side is real.
const http = require("node:http");
const crypto = require("node:crypto");
const { test, expect, openApp } = require("./helpers");

const b64u = b => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function decrypt(body, ecdh, auth) {
  const salt = body.subarray(0, 16), idlen = body[20], asPublic = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const hmac = (k, d) => crypto.createHmac("sha256", k).update(d).digest();
  const ikm = hmac(hmac(auth, ecdh.computeSecret(asPublic)), Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const d = crypto.createDecipheriv("aes-128-gcm", hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16), hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12));
  d.setAuthTag(ct.subarray(ct.length - 16));
  const p = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  return JSON.parse(p.subarray(0, p.length - 1).toString());
}

test("Phone reminders: on, a reminder arrives for the phone only, test button, off", async ({ page, browser }) => {
  const got = [];
  const service = http.createServer((req, res) => { const parts = []; req.on("data", c => parts.push(c)); req.on("end", () => { got.push({ auth: req.headers.authorization, body: Buffer.concat(parts) }); res.statusCode = 201; res.end(); }); });
  await new Promise(r => service.listen(0, "127.0.0.1", r));
  const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  const fakeSub = { endpoint: `http://127.0.0.1:${service.address().port}/push/phone1`, keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) } };

  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000); d.setUTCDate(d.getUTCDate() + 3);
    caseData.clerkCalendarEvents = [{ date: d.toISOString().slice(0, 10), time: "09:00", title: "Hearing on the secret motion", type: "hearing" }];
  });
  // Saved on the server, which is what the check reads
  await page.evaluate(async () => { saveCaseState(); await saveCaseToCloud(); });
  await page.locator("#phoneAppsBtn").click();
  const hub = page.locator("dialog[open]").last().locator(".pa-hub");
  for (const box of await hub.locator('input[name="paHubNew"]').all()) await box.uncheck();
  await hub.locator('input[name="paHubNew"][value="card"]').check();
  await hub.getByRole("button", { name: "Add to my phone" }).click();
  const url = new URL(new URL((await hub.locator(".phone-qr-url").textContent()).trim()).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  await phoneCtx.addInitScript(sub => {
    let current = null;
    Notification.requestPermission = async () => "granted";
    PushManager.prototype.getSubscription = async function () { return current; };
    PushManager.prototype.subscribe = async function () { current = { ...sub, toJSON() { return sub; }, unsubscribe: async () => { current = null; return true; } }; return current; };
  }, fakeSub);
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator("#hubRemind")).toBeVisible();
  await expect(phone.locator("#hubRemindOn")).not.toBeChecked();
  await phone.locator("#hubRemindOn").check();
  await expect(phone.locator("#hubRemindStatus")).toContainText("Reminders are on");
  await expect(phone.locator('input[name="hubDay"]:checked')).toHaveCount(3);
  if (process.env.REM_SHOT) await phone.screenshot({ path: process.env.REM_SHOT, fullPage: true });

  // SuperSuit's check: the hearing 3 days out sends one reminder, kind and date only, pointing at the Case card
  expect(await page.evaluate(async () => (await (await fetch("/api/companion/reminders/check", { method: "POST" })).json()).sent)).toBe(1);
  expect(got).toHaveLength(1);
  expect(got[0].auth).toMatch(/^vapid t=.+, k=.+/);
  const msg = decrypt(got[0].body, ecdh, auth);
  expect(msg.title).toBe("Court date in 3 days");
  expect(msg.body).not.toContain("secret");
  expect(msg.url).toMatch(/^\/a\/(court|card)\/[0-9a-f]{40}\/$/);   // Court day when it is on the home, else the Case card
  // Not again on the same day
  expect(await page.evaluate(async () => (await (await fetch("/api/companion/reminders/check", { method: "POST" })).json()).sent)).toBe(0);

  // Titles on: the next one says what it is
  await phone.locator("#hubRemindTitles").check();
  await expect(phone.locator("#hubRemindStatus")).toHaveText("Saved.");
  await phone.locator("#hubRemindTest").click();
  await expect(phone.locator("#hubRemindStatus")).toContainText("Sent.");
  expect(decrypt(got[1].body, ecdh, auth).title).toBe("SuperSuit reminders are on");

  await phone.locator("#hubRemindOn").uncheck();
  await expect(phone.locator("#hubRemindStatus")).toHaveText("Reminders are off.");
  expect(await page.evaluate(async () => (await (await fetch("/api/companion/reminders/check", { method: "POST" })).json()).sent)).toBe(0);
  expect(got).toHaveLength(2);
  await phoneCtx.close();
  service.close();
});
