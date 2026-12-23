// Installable app (issue #350): the manifest and service worker are served, the worker registers, a home screen
// shortcut (?action=journal) opens its screen, and due deadlines become one-time reminders on the device.
const { test, expect, openApp } = require("./helpers");

test("manifest, service worker, shortcuts and reminders", async ({ page, request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.display).toBe("standalone");
  expect(manifest.shortcuts.map(s => s.url)).toContain("/?action=journal");
  for (const icon of manifest.icons) expect((await request.get(icon.src)).status()).toBe(200);
  expect(await (await request.get("/sw.js")).text()).toContain("opencase-app");

  await page.addInitScript(() => { window.__allowServiceWorker = true; });
  await openApp(page);
  await page.waitForFunction(() => navigator.serviceWorker.getRegistration().then(r => !!r), null, { timeout: 10_000 });

  await page.goto("/?action=journal");
  await page.waitForFunction(() => window.caseStateLoaded === true);
  await expect(page.locator("dialog[open] .tf-input")).toBeVisible();   // the journal shortcut opens Testify
  expect(page.url()).not.toContain("action=");
  await page.keyboard.press("Escape");

  const shown = await page.evaluate(async () => {
    caseData.docketWatch = { entries: [{ id: "d1", number: 12, text: "Order on motion to compel" }] };
    // Headless Chromium always reports "denied", so stand in for a person who allowed notifications
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    window.__shown = [];
    window.showAppNotification = async (title, body) => { window.__shown.push(title + ": " + body); return true; };
    await setAppNotifications(true);
    const first = await checkAppNotifications();
    const again = await checkAppNotifications();
    return { first: first.length, again: again.length, shown: window.__shown };
  });
  // Turning reminders on shows what's due straight away, and only once
  expect(shown.shown).toEqual(["New docket entry: No. 12: Order on motion to compel"]);
  expect(shown.first + shown.again).toBe(0);
});
