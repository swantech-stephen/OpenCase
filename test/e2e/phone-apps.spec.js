// Phone apps (#1134, #1135): add the Scanner to a phone, photograph two pages on the phone, the scan waits in the
// workspace's inbox and is added as one PDF exhibit that records where it came from
const { test, expect, openApp } = require("./helpers");

test("Phone apps: Scanner sends a scan that becomes one PDF exhibit", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.locator("#phoneAppsBtn").click();
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".pa-app-card[data-app='scanner']")).toBeVisible();
  await dlg.locator(".pa-app-card[data-app='scanner'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  expect(shown).toMatch(/\/a\/scanner\/[0-9a-f]{40}\/$/);
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  const manifest = await phone.evaluate(async () => (await fetch(document.querySelector("link[rel=manifest]").href)).json());
  expect(manifest).toMatchObject({ display: "standalone", start_url: new URL(url).pathname });
  const jpeg = async color => Buffer.from((await phone.evaluate(c => {
    const cv = document.createElement("canvas"); cv.width = 85; cv.height = 110;
    const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 85, 110); g.fillStyle = c; g.fillRect(10, 10, 60, 8);
    return cv.toDataURL("image/jpeg");
  }, color)).split(",")[1], "base64");
  await phone.setInputFiles("#scPick", [
    { name: "p1.jpg", mimeType: "image/jpeg", buffer: await jpeg("#222") },
    { name: "p2.jpg", mimeType: "image/jpeg", buffer: await jpeg("#444") }
  ]);
  await expect(phone.locator(".sc-pages li")).toHaveCount(2);
  const title = phone.locator("#scTitle");
  await title.fill("Eviction notice from the door");
  if (process.env.PA_SHOT) await phone.screenshot({ path: process.env.PA_SHOT });
  await phone.locator("#scSave").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(1);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phoneCtx.close();

  // The workspace's inbox
  await dlg.getByRole("button", { name: "Close" }).last().click().catch(() => {});
  await page.keyboard.press("Escape").catch(() => {});
  await expect.poll(() => page.evaluate(async () => (await fetchCompanionInbox()).items.length)).toBe(1);
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-inbox")).toContainText("Eviction notice from the door");
  if (process.env.PA_SHOT2) await inbox.screenshot({ path: process.env.PA_SHOT2 });
  await inbox.getByRole("button", { name: "Add as evidence (one PDF)" }).click();
  await expect.poll(() => page.evaluate(() => CaseDocs.exhibits(caseData).length), { timeout: 20_000 }).toBe(1);
  // The exhibit appears before the accept finishes marking where it came from
  await expect.poll(() => page.evaluate(() => !!CaseDocs.exhibits(caseData)[0].companionSource), { timeout: 20_000 }).toBe(true);
  const ex = await page.evaluate(() => CaseDocs.exhibits(caseData)[0]);
  expect(ex.companionSource).toMatchObject({ app: "scanner" });
  expect(ex.companionSource.files).toHaveLength(2);
  expect(ex.companionSource.files[0].sha256).toMatch(/^[0-9a-f]{64}$/);
  await expect.poll(() => page.evaluate(async () => (await fetchCompanionInbox()).items.length)).toBe(0);
});
