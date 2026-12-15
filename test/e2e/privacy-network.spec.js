// Privacy & network (#316): offline mode blocks outside hosts on the server and in the page, shows a badge, switches
// off features that need the internet, and the Network panel lists what was blocked
const { test, expect, openApp } = require("./helpers");

// Offline mode is remembered by the server, so never leave it on for the next test
test.afterEach(async ({ page }) => { await page.evaluate(() => fetch("/api/network", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ offline: false }) })).catch(() => {}); });

test("offline mode blocks outside requests and the panel lists them", async ({ page }) => {
  await openApp(page);
  await expect(page.locator("#networkStatus")).toHaveText("Online");
  await page.evaluate(() => { openPrivacyNetwork(); });
  const pn = page.locator("dialog[open] .pn");
  await pn.locator(".pn-offline").check();
  await expect(page.locator("#networkStatus")).toHaveText("Offline");
  await expect(page.locator("[data-needs-internet]").first()).toBeDisabled();

  const out = await page.evaluate(async () => {
    const server = await (await fetch("/api/precedent/search?q=negligence", { credentials: "same-origin" })).json();
    let browser = "";
    try { await fetch("https://api.example.com/x"); } catch (e) { browser = e.message; }
    let local = "";
    try { await fetch("http://127.0.0.1:9/none"); } catch (e) { local = e.message; }
    return { server: server.error, browser, local };
  });
  expect(out.server).toContain("Offline mode is on");
  expect(out.browser).toContain("Offline mode is on");
  expect(out.local).not.toContain("Offline mode");

  await pn.getByRole("button", { name: "Refresh" }).click();
  await expect(pn.locator(".pn-table")).toContainText("www.courtlistener.com");
  await expect(pn.locator(".pn-table")).toContainText("Case law");
  await expect(pn.locator(".pn-table")).toContainText("api.example.com");
  await expect(pn.locator(".pn-table")).toContainText("1 blocked");

  // Remembered after a reload, then turned off again
  await page.reload();
  await expect(page.locator("#networkStatus")).toHaveText("Offline");
  await page.evaluate(() => setOfflineMode(false));
  await expect(page.locator("#networkStatus")).toHaveText("Online");
  await expect(page.locator("[data-needs-internet]").first()).toBeEnabled();
});
