// Case card (#1168): read-only on the phone, kept for no signal, updated when sent again, and never on a helper's phone.
const { test, expect, openApp } = require("./helpers");

test("Case card: the case's who, where and when on the phone, offline after one visit", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    Object.assign(caseData.caseInfo, { plaintiff: "Ann Lee", defendant: "Acme Corp", caseNumber: "26-CV-0180", judge: "Hon. R. Diaz", county: "Cobb",
      serveOnName: "Jo Park, Esq., Counsel for Defendant", serveOnAddress: "1 Main St, Atlanta, GA (404) 555-0199 jo@park.example" });
    caseData.clerkCalendarEvents = [{ date: "2099-05-01", time: "9:00 AM", title: "Motion hearing", type: "hearing", location: "Courtroom 4B" }];
    People.add(caseData, { name: "Sam Witness", role: "Witness", contact: "678-555-0111" });
    saveCaseState();
  });
  await page.locator("#phoneAppsBtn").click();
  const card = page.locator("dialog[open]").last().locator(".pa-app-card[data-app='card']");
  await expect(card.locator(".pa-helper")).toHaveCount(0);
  await card.locator(".pa-add").click();
  const shown = (await card.locator(".phone-qr-url").textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator(".cc-head")).toContainText("Ann Lee v. Acme Corp");
  await expect(phone.locator(".cc-head")).toContainText("26-CV-0180");
  await expect(phone.locator(".cc-head")).toContainText("Hon. R. Diaz");
  await expect(phone.locator(".cc-side", { hasText: "Defendant" }).locator('a[href^="tel:"]')).toHaveAttribute("href", "tel:4045550199");
  await expect(phone.locator(".cc-side", { hasText: "Defendant" }).locator('a[href^="mailto:"]')).toHaveText(/jo@park.example/);
  await expect(phone.locator(".cc-dates")).toContainText("Motion hearing");
  await expect(phone.locator(".cc-people")).toContainText("Sam Witness");
  await expect(phone.locator("#cpSent")).toBeHidden();
  if (process.env.CC_SHOT) await phone.screenshot({ path: process.env.CC_SHOT, fullPage: true });

  // No signal: it still shows from what the phone kept
  await phone.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
  await phone.reload();
  await phone.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15_000 });
  await phoneCtx.setOffline(true);
  await phone.reload();
  await expect(phone.locator(".cc-head")).toContainText("26-CV-0180");
  await phoneCtx.setOffline(false);

  // A change in the case reaches the phone when the card is sent again
  await page.evaluate(() => { caseData.caseInfo.judge = "Hon. M. Ortiz"; });
  await page.locator("dialog[open]").last().locator(".pa-card-send").click();
  await expect(page.locator("#toastRegion .toast").last()).toContainText("1 phone");
  await phone.reload();
  await expect(phone.locator(".cc-head")).toContainText("Hon. M. Ortiz");

  // A helper's link can't be made for it
  const res = await page.evaluate(async () => (await fetch("/api/companion/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ app: "card", helper: "Mom" }) })).status);
  expect(res).toBe(400);
  await phoneCtx.close();
});
