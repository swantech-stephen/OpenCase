// Add photos from phone (#204): the workspace shows a QR code for a short-lived link; a phone with no account opens
// it and sends a photo, which is added as evidence; closing the window ends the link
const { test, expect, openApp } = require("./helpers");

test("a phone sends a photo through the QR link and it becomes evidence", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.evaluate(() => { openPhoneUpload(); });
  const dialog = page.locator("dialog[open]");
  await expect(dialog.locator(".phone-qr-code svg")).toBeVisible();
  const shown = (await dialog.locator(".phone-qr-url").textContent()).trim();
  expect(shown).toMatch(/\/phone\/[0-9a-f]{32}$/);
  // Opened at 127.0.0.1, the QR code points at this computer's network address instead (when it has one),
  // and since the test server only listens on 127.0.0.1 the dialog says how to let the phone in
  if (!/\/\/127\.0\.0\.1:/.test(shown)) {
    expect(shown).not.toMatch(/\/\/(localhost|127\.)/);
    await expect(dialog.locator(".phone-qr-hint")).toContainText("HOST=0.0.0.0");
  }
  const url = new URL(new URL(shown).pathname, page.url()).href; // the test's phone reaches the server on 127.0.0.1

  // The phone: no account, just the link
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator("h1")).toHaveText("Send to OpenCase");
  const jpeg = Buffer.from((await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 40; c.height = 30;
    const g = c.getContext("2d"); g.fillStyle = "#c33"; g.fillRect(0, 0, 40, 30);
    return c.toDataURL("image/jpeg");
  })).split(",")[1], "base64");
  await phone.setInputFiles("#phonePick", [{ name: "IMG_0001.jpg", mimeType: "image/jpeg", buffer: jpeg }]);
  await expect(phone.locator("#phoneSent li")).toContainText("Sent ✓");

  // The workspace adds it as evidence
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1, null, { timeout: 20_000 });
  await expect(dialog.locator(".phone-qr-status")).toContainText("Added 1 file as evidence");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[0].pages.length)).toBeGreaterThan(0);
  await expect(page.locator("body")).toContainText("IMG_0001.jpg");

  // Closing the window ends the link; the phone's page and sends are refused after that
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect.poll(async () => (await phone.request.get(url)).status()).toBe(404);
  const refused = await phone.request.post(`${url.replace("/phone/", "/api/phone-upload/")}/send`, { headers: { "Content-Type": "image/jpeg" }, data: Buffer.from("x") });
  expect(refused.status()).toBe(404);
  await phoneCtx.close();
});
