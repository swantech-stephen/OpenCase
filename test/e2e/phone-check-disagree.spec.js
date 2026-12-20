// Check (#1243): when the two readers disagree, the phone shows the other reading, marks both on the page text, and
// "It says …" sends the other reading as the fix; accepting it in the workspace fixes the field.
const { test, expect, openApp } = require("./helpers");

test("Check: the other reader's reading on the phone, It says …, accepted as the fix", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    CaseDocs.add(caseData, { id: "Exhibit 1", name: "Stub.pdf", pages: [{ rawText: "ACME FARMS PAY STUB\nPay date 03/15/2026\nGross pay 1,265.00\nNet pay 980.00\nYTD 1,250.00" }] }, "exhibit");
    const uid = journalExhibitUid(CaseDocs.exhibits(caseData)[0]);
    const s = { id: "S1", exhibitUid: uid, cite: "Exhibit 1, Pg 1", readBy: "model", payDate: "2026-03-15", gross: 125000, net: 98000 };
    ToCheck.setAlt(s, { gross: 126500 }, "text");
    caseData.payStubs = { stubs: [s] };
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
  await expect(tc.locator(".tc-sent")).toContainText("Sent 3 fields");

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator(".ck-label")).toHaveText("Gross pay");
  await expect(phone.locator(".ck-value")).toHaveText("$1,250.00");
  await expect(phone.locator(".ck-alt")).toContainText("The page's text read $1,265.00");
  await expect(phone.locator(".ck-text mark:not(.ck-mark-alt)")).toHaveText("1,250.00");
  await expect(phone.locator(".ck-text mark.ck-mark-alt")).toHaveText("1,265.00");
  if (process.env.SHOT) await phone.screenshot({ path: process.env.SHOT });
  await phone.getByRole("button", { name: "It says $1,265.00" }).click();
  await expect(phone.locator(".ck-label")).toHaveText("Net pay");
  await expect(phone.locator(".ck-alt")).toHaveCount(0);
  await expect(phone.getByRole("button", { name: /^It says/ })).toHaveCount(0);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  const item = inbox.locator(".pa-item", { hasText: "Gross pay" });
  await expect(item).toContainText("fixed to $1,265.00");
  await item.getByRole("button", { name: "Use the fix" }).click();
  await expect(inbox.locator(".pa-item")).toHaveCount(0);
  const out = await page.evaluate(() => ({ gross: caseData.payStubs.stubs[0].gross, check: caseData.toCheck["paystub:S1:gross"], disagree: ToCheck.counts(caseData).disagree }));
  expect(out.gross).toBe(126500);
  expect(out.check).toMatchObject({ how: "fixed", by: "phone", value: 126500 });
  expect(out.disagree).toBe(0);
});
