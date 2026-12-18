// Account security (#178): two-factor sign-in with an authenticator code or a recovery code, signing out other
// browsers, the sign-in history, and an administrator requiring two-factor sign-in
const { test, expect, openApp, routeExternal, signIn, PASSWORD } = require("./helpers");
const TOTP = require("../../modules/totp");

const post = (page, url, body) => page.evaluate(async ({ url, body }) => {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}, { url, body });

async function signInWithCode(page, email, code) {
  await page.goto("/login.html");
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await page.click("#btn-text");
  await expect(page.locator("#code-form")).toBeVisible();
  await page.fill("#code", code);
  await page.locator("#code-form button[type=submit]").click();
  await page.waitForURL(url => !/login/.test(url.pathname));
}

test("two-factor sign-in, recovery codes, signing out other browsers and sign-in history", async ({ page, browser }) => {
  await openApp(page);
  const email = await page.evaluate(async () => (await (await fetch("/api/auth/me")).json()).user.email);

  // Set up two-factor sign-in
  await page.locator("#settingsMenu > summary").click();
  await page.getByRole("button", { name: "Security" }).click();
  const dialog = page.locator("dialog.app-dialog");
  await dialog.getByRole("button", { name: "Set up two-factor sign-in" }).click();
  const key = (await dialog.locator(".account-security-key").textContent()).replace(/\s/g, "");
  await dialog.locator(".account-security-code").fill("000000");
  await dialog.getByRole("button", { name: "Turn on" }).click();
  await expect(dialog).toContainText("That code is not right");
  const step = Math.floor(Date.now() / 30000);
  await dialog.locator(".account-security-code").fill(TOTP.codeAt(key, step));
  await dialog.getByRole("button", { name: "Turn on" }).click();
  await expect(dialog).toContainText("Save these recovery codes");
  const codes = (await dialog.locator(".account-security-codes").textContent()).trim().split(/\s+/);
  expect(codes).toHaveLength(10);
  await dialog.getByRole("button", { name: "I've saved them" }).click();
  await expect(dialog).toContainText("10 recovery codes left");
  await dialog.getByRole("button", { name: "Close" }).click();

  // A second browser: the password alone isn't enough; the next authenticator code is
  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  await routeExternal(other);
  const second = await other.newPage();
  await second.goto("/login.html");
  const passwordOnly = await post(second, "/api/auth/login", { email, password: PASSWORD });
  expect(passwordOnly.body.twoFactor).toBe(true);
  expect((await second.evaluate(() => fetch("/api/case/load").then(r => r.status)))).toBe(401);
  await signInWithCode(second, email, TOTP.codeAt(key, step + 1));
  expect(await second.evaluate(() => fetch("/api/auth/me").then(r => r.status))).toBe(200);

  // The same code can't be used twice; a recovery code works once
  const third = await (await browser.newContext({ baseURL: test.info().project.use.baseURL })).newPage();
  await third.goto("/login.html");
  const ticket = (await post(third, "/api/auth/login", { email, password: PASSWORD })).body.ticket;
  expect((await post(third, "/api/auth/2fa", { ticket, code: TOTP.codeAt(key, step + 1) })).status).toBe(400);
  expect((await post(third, "/api/auth/2fa", { ticket, code: codes[0] })).status).toBe(200);
  const ticket2 = (await post(third, "/api/auth/login", { email, password: PASSWORD })).body.ticket;
  expect((await post(third, "/api/auth/2fa", { ticket: ticket2, code: codes[0] })).status).toBe(400);

  // Sign out everywhere else: the other browsers lose access, this one keeps it
  await page.locator("#settingsMenu > summary").click();
  await page.getByRole("button", { name: "Security" }).click();
  await expect(dialog).toContainText("(this browser)");
  await expect(dialog).toContainText("9 recovery codes left");
  await expect(dialog.locator(".account-security-history")).toContainText("recovery code");
  await expect(dialog.locator(".account-security-history")).toContainText("wrong two-factor code");
  await dialog.getByRole("button", { name: "Sign out everywhere else" }).click();
  await expect(page.locator("body")).toContainText("Signed out of every other browser.");
  expect(await second.evaluate(() => fetch("/api/auth/me").then(r => r.status))).toBe(401);
  expect(await third.evaluate(() => fetch("/api/auth/me").then(r => r.status))).toBe(401);
  expect(await page.evaluate(() => fetch("/api/auth/me").then(r => r.status))).toBe(200);

  // Turning it off needs the password
  await dialog.getByRole("button", { name: "Turn off" }).click();
  await dialog.locator(".account-security-password input").fill("wrong");
  await dialog.locator("[data-act=confirm-disable]").click();
  await expect(dialog).toContainText("That password is not right");
  // The password form stays open after a wrong password: fill it again rather than clicking Turn off,
  // which would resend the wrong one and clear the field when its answer comes back.
  await dialog.locator(".account-security-password input").fill(PASSWORD);
  await dialog.locator("[data-act=confirm-disable]").click();
  await expect(dialog).toContainText("Set up two-factor sign-in");
  await dialog.getByRole("button", { name: "Close" }).click();
  await other.close();
});

test("an administrator can require two-factor sign-in", async ({ page, admin }) => {
  const setRequired = on => admin.evaluate(async on => (await fetch("/api/admin/settings", {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ require2fa: on })
  })).status, on);
  expect(await setRequired(true)).toBe(200);
  try {
    await page.goto("/login.html");
    const status = await page.evaluate(() => fetch("/api/case/load").then(async r => ({ status: r.status, body: await r.json() })));
    expect(status.status).toBe(403);
    expect(status.body.needsTwoFactor).toBe(true);
    await openApp(page);
    const dialog = page.locator("dialog.app-dialog");
    await expect(dialog).toContainText("Your administrator requires two-factor sign-in.");
  } finally {
    expect(await setRequired(false)).toBe(200);
  }
});
