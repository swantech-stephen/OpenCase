// Testify's phone link: the page stays usable (home-screen manifest), a note with a photo sent from the phone lands
// in the case's notes, a note written offline waits on the phone and sends later, and turning the link off ends it
const { test, expect, openApp } = require("./helpers");

test("Testify phone link: notes and photos from the phone, offline queue, turn off", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.evaluate(() => openTestify());
  const main = page.locator("dialog[open]").first();
  await main.getByRole("button", { name: "Phone link" }).click();
  const linkDlg = page.locator("dialog[open]").last();
  await linkDlg.getByRole("button", { name: "Make a phone link" }).click();
  const shown = (await linkDlg.locator(".phone-qr-url").textContent()).trim();
  expect(shown).toMatch(/\/t\/[0-9a-f]{40}\/$/);
  await expect(linkDlg.locator(".phone-qr-code svg")).toBeVisible();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  const manifest = await phone.evaluate(async () => (await fetch(document.querySelector("link[rel=manifest]").href)).json());
  expect(manifest).toMatchObject({ name: "Testify", display: "standalone", start_url: new URL(url).pathname });
  const jpeg = Buffer.from((await phone.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 40; c.height = 30;
    const g = c.getContext("2d"); g.fillStyle = "#3c6"; g.fillRect(0, 0, 40, 30);
    return c.toDataURL("image/jpeg");
  })).split(",")[1], "base64");
  await phone.locator("#tfText").fill("Water leaking through the ceiling again #landlord");
  await phone.setInputFiles("#tfPick", [{ name: "ceiling.jpg", mimeType: "image/jpeg", buffer: jpeg }]);
  await expect(phone.locator("#tfAttached li")).toContainText("Attached ✓");
  await phone.getByRole("button", { name: "Save note" }).click();
  await expect(phone.locator("#tfStatus")).toHaveText("Saved ✓");
  await expect(phone.locator("#tfSent li")).toHaveCount(1);
  if (process.env.TFP_SHOT) { await phone.locator("#tfText").fill("Landlord's guy came by, no notice. #landlord"); await phone.screenshot({ path: process.env.TFP_SHOT }); await phone.locator("#tfText").fill(""); }

  // Installed and offline: the app opens from its saved copy, and a note waits on the phone until there's signal
  await phone.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration()) && !!navigator.serviceWorker.controller || (await navigator.serviceWorker.ready, location.reload(), false), null, { timeout: 15_000 }).catch(() => {});
  await phone.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15_000 });
  await phoneCtx.setOffline(true);
  await phone.reload();
  await expect(phone.locator("#tfText")).toBeVisible();
  await expect(phone.locator("#tfSent li")).toHaveCount(1);
  await phone.locator("#tfText").fill("Written with no signal");
  // when it happened, where and who was there (#1419) wait on the phone with the words
  await phone.locator("#tfMore summary").click();
  await phone.locator("#tfAt").fill("2026-05-02T21:15");
  await phone.locator("#tfWhere").fill("12 Elm St");
  await phone.locator("#tfWho").fill("Dana Reyes, Sam Poe");
  if (process.env.TFP_SHOT2) await phone.screenshot({ path: process.env.TFP_SHOT2 });
  await phone.getByRole("button", { name: "Save note" }).click();
  await expect(phone.locator("#tfWhere")).toHaveValue("");
  await expect(phone.locator("#tfStatus")).toContainText("No signal");
  await expect(phone.locator("#tfSent li.is-waiting")).toHaveCount(1);
  await phoneCtx.setOffline(false);
  await phone.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(phone.locator("#tfSent li.is-waiting")).toHaveCount(0);

  // The workspace collects both
  await linkDlg.getByRole("button", { name: "Close" }).click();
  const got = await page.evaluate(() => collectTestifyPhone());
  expect(got).toBe(2);
  const notes = await page.evaluate(() => caseData.testify);
  expect(notes.map(n => n.text)).toEqual(["Water leaking through the ceiling again #landlord", "Written with no signal"]);
  expect(notes[0]).toMatchObject({ source: "phone" });
  expect([notes[0].where, notes[0].who]).toEqual([undefined, undefined]);
  expect([notes[1].at, notes[1].where, notes[1].who]).toEqual(["2026-05-02T21:15", "12 Elm St", ["Dana Reyes", "Sam Poe"]]);
  expect(notes[0].files).toHaveLength(1);
  expect(notes[0].sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(await page.evaluate(uid => testifyFileLabel(uid), notes[0].files[0])).toBe("Exhibit 1");
  expect(await page.evaluate(() => collectTestifyPhone())).toBe(0);

  // Turning the link off ends it
  await page.evaluate(() => { openTestifyPhoneLink(); });
  await page.locator("dialog[open]").last().getByRole("button", { name: "Turn the link off" }).click();
  await expect(page.locator("dialog[open]").last().getByRole("button", { name: "Make a phone link" })).toBeVisible();
  const gone = await phone.goto(url);
  expect(gone.status()).toBe(404);
  await phoneCtx.close();
});

test("Testify phone link: an http link explains the shortcut limit and takes an https address", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.evaluate(() => { openTestifyPhoneLink(); });
  const dlg = page.locator("dialog[open]").last();
  await dlg.getByRole("button", { name: "Make a phone link" }).click();
  // SuperSuit serves the link over https with its own certificate too, so the window explains trusting it once
  await expect(dlg.locator(".tf-link-cert")).toContainText("trust this computer's SuperSuit certificate");
  await expect(dlg.locator(".tf-link-print")).toHaveText(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  await expect(dlg.locator(".tf-link-insecure")).toHaveCount(0);
  const httpUrl = (await dlg.locator(".phone-qr-url").textContent()).trim();

  await dlg.getByRole("button", { name: "Use an https address" }).click();
  const https = page.locator("dialog[open]").last();
  await expect(https.locator(".tf-https-cmd")).toContainText("tailscale serve --bg");
  await https.locator(".tf-https-url").fill("http://my-pc.example.ts.net");
  await https.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("dialog[open]").last().locator(".tf-https-status")).toContainText("must start with https://");
  await page.locator("dialog[open]").last().locator(".tf-https-url").fill("https://my-pc.example.ts.net/");
  await page.locator("dialog[open]").last().getByRole("button", { name: "Save" }).click();
  await expect(dlg.locator(".phone-qr-url")).toHaveText(/^https:\/\/my-pc\.example\.ts\.net\/t\/[0-9a-f]{40}\/$/);
  await expect(dlg.locator(".tf-link-cert")).toHaveCount(0);
  // The saved link reports itself as https
  const pu = await page.evaluate(async () => (await (await fetch("/api/testify/link")).json()).secure);
  expect(pu).toBe(true);
  await page.evaluate(() => fetch("/api/phone/https-address", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "" }) }));

  // On a plain http address the phone page says what that means
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.addInitScript(() => Object.defineProperty(window, "isSecureContext", { value: false }));
  const phoneUrl = new URL(new URL(httpUrl).pathname, page.url()).href;
  // A phone that doesn't trust the certificate yet gets the one-time steps and the certificate to download
  await phone.goto(phoneUrl);
  await expect(phone.locator("#tfCert")).toBeVisible();
  const print = await page.evaluate(async () => (await (await fetch("/api/phone-cert/info")).json()).fingerprint);
  await expect(phone.locator("#tfCertPrint")).toHaveText(print);
  await expect(phone.locator("#tfInsecureHint")).toBeHidden();
  const crt = await phone.evaluate(async () => { const r = await fetch("/phone-cert/opencase.crt"); return { type: r.headers.get("content-type"), first: new Uint8Array(await r.arrayBuffer())[0] }; });
  expect(crt).toEqual({ type: "application/x-x509-ca-cert", first: 0x30 });
  if (process.env.TFP_SHOT) await phone.screenshot({ path: process.env.TFP_SHOT, fullPage: true });
  // With no https available, it says what a plain http address means
  await phone.route("**/api/phone-cert/info", r => r.fulfill({ json: { httpsPort: null } }));
  await phone.reload();
  await expect(phone.locator("#tfInsecureHint")).toBeVisible();
  await expect(phone.locator("#tfCert")).toBeHidden();
  await phoneCtx.close();

  // A phone that trusts it moves to https by itself, and notes still waiting come along
  const trusted = await browser.newContext({ viewport: { width: 390, height: 800 }, ignoreHTTPSErrors: true });
  const tp = await trusted.newPage();
  await tp.addInitScript(() => { if (location.protocol === "http:") Object.defineProperty(window, "isSecureContext", { value: false }); });
  await tp.goto(phoneUrl);
  await tp.waitForURL(/^https:\/\/[^/]+:\d+\/t\/[0-9a-f]{40}\/$/);
  await expect(tp.locator("#tfText")).toBeVisible();
  await expect(tp.locator("#tfCert")).toBeHidden();
  const carry = [{ text: "Carried over from http", files: [], at: "2026-01-02T03:04", cid: "carry-1" }];
  await tp.goto(`${tp.url()}#carry=${encodeURIComponent(JSON.stringify(carry))}`);
  await tp.reload();
  await expect(tp.locator("#tfSent li").first()).toContainText("Carried over from http");
  await expect(tp.locator("#tfSent li.is-waiting")).toHaveCount(0);
  expect(new URL(tp.url()).hash).toBe("");
  await trusted.close();
  expect(await page.evaluate(() => collectTestifyPhone())).toBe(1);
});
