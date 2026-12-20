// Check (#1229): To check's next fields go to the phone with their pages, are answered there with no signal, and
// accepting the answers in the workspace marks them checked (one with its fixed value); a skipped one stays pending.
const { test, expect, openApp } = require("./helpers");

test("Check: three fields to the phone, Right, Fix and Skip, accepted in the workspace", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    const c = Object.assign(document.createElement("canvas"), { width: 300, height: 400 });
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 300, 400); x.fillStyle = "#000"; x.font = "22px sans-serif";
    x.fillText("ACME FARMS PAY STUB", 20, 60); x.fillText("Pay date 03/15/2026", 20, 120); x.fillText("Gross pay 1,250.00", 20, 180); x.fillText("Net pay 980.00", 20, 240);
    CaseDocs.add(caseData, { id: "Exhibit 1", name: "Stub.pdf", pages: [{ imageBase64: c.toDataURL("image/png"), rawText: "ACME FARMS PAY STUB\nPay date 03/15/2026\nGross pay 1,250.00\nNet pay 980.00" }] }, "exhibit");
    const uid = journalExhibitUid(CaseDocs.exhibits(caseData)[0]);
    caseData.payStubs = { stubs: [{ id: "S1", exhibitUid: uid, cite: "Exhibit 1, Pg 1", readBy: "model", payDate: "2026-03-15", gross: 125000, net: 98000 }] };
    saveCaseState();
  });
  expect(await page.evaluate(() => ToCheck.pending(caseData).map(x => x.label))).toEqual(["Gross pay", "Net pay", "Pay date"]);

  await page.locator("#phoneAppsBtn").click();
  const apps = page.locator("dialog[open]").last();
  await apps.locator(".pa-app-card[data-app='check'] .pa-add").click();
  const shown = (await apps.locator(".pa-app-card[data-app='check'] .phone-qr-url").textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  await page.evaluate(() => { openToCheck(); });
  const tc = page.locator("dialog[open]").last();
  await tc.getByRole("button", { name: "Send the next 3 to my phone" }).click();
  await expect(tc.locator(".tc-sent")).toContainText("Sent 3 fields with 1 page");

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator(".ck-label")).toHaveText("Gross pay");
  await expect(phone.locator(".ck-page img")).toBeVisible({ timeout: 15_000 });
  await phone.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
  await phone.reload();
  await phone.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15_000 });

  // No signal: the batch and its page are on the phone
  await phoneCtx.setOffline(true);
  await phone.reload();
  await expect(phone.locator(".ck-count")).toContainText("1 of 3");
  const img = phone.locator(".ck-page img");
  await expect(img).toBeVisible();
  expect(await img.evaluate(i => i.complete && i.naturalWidth)).toBe(300);
  await expect(phone.locator(".ck-text mark")).toHaveText("1,250.00");
  if (process.env.SHOT) await phone.screenshot({ path: process.env.SHOT });
  await phone.getByRole("button", { name: "Fix" }).click();
  await phone.locator("#ckValue").fill("1,265.00");
  await phone.getByRole("button", { name: "Save" }).click();
  await expect(phone.locator(".ck-label")).toHaveText("Net pay");
  await phone.getByRole("button", { name: "Right" }).click();
  await expect(phone.locator(".ck-label")).toHaveText("Pay date");
  await phone.getByRole("button", { name: "Skip" }).click();
  await expect(phone.locator(".ck-label")).toHaveText("Pay date");   // only one left: skipping comes back to it
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(2);
  await phoneCtx.setOffline(false);
  await phone.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phoneCtx.close();

  // Nothing changed in the case until they're accepted
  expect(await page.evaluate(() => ToCheck.counts(caseData).toCheck)).toBe(3);
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(2);
  await expect(inbox.locator(".pa-item", { hasText: "Gross pay: fixed to 1,265.00 (read as $1,250.00)" })).toHaveCount(1);
  await inbox.locator(".pa-item", { hasText: "Net pay" }).getByRole("button", { name: "Mark it checked" }).click();
  await expect(inbox.locator(".pa-item")).toHaveCount(1);
  await inbox.locator(".pa-item", { hasText: "Gross pay" }).getByRole("button", { name: "Use the fix" }).click();
  await expect(inbox.locator(".pa-item")).toHaveCount(0);
  const out = await page.evaluate(() => ({ stub: caseData.payStubs.stubs[0], checks: caseData.toCheck, left: ToCheck.pending(caseData).map(x => x.label) }));
  expect(out.stub.gross).toBe(126500);
  expect(out.checks["paystub:S1:net"]).toMatchObject({ how: "right", by: "phone" });
  expect(out.checks["paystub:S1:gross"]).toMatchObject({ how: "fixed", by: "phone", value: 126500, was: 125000 });
  expect(out.left).toEqual(["Pay date"]);
});
