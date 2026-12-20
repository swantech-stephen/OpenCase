// Snap a paper, read it on the computer (#1204): the Scanner's "What is it?" goes with the pages; accepting the scan
// recognizes its text and opens the matching reader with it read. Without text yet, the document's card offers that
// reader. (Text recognition is stubbed here: the browser's OCR library comes from a CDN.)
const { test, expect, openApp } = require("./helpers");

const STUB = `ACME FARMS LLC\nEarnings Statement\nEmployer: Acme Farms LLC\nPay Period: 03/01/2026 - 03/14/2026\nPay Date: 03/20/2026\nEarnings        Hours   Rate    Current   YTD\nRegular         80.00   15.00   1,200.00  4,800.00\nGross Pay                       $1,290.00\nNet Pay                         $1,021.40`;

test("Scanner: a pay stub from the phone opens Hours and pay with it read", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.locator("#phoneAppsBtn").click();
  const dlg = page.locator("dialog[open]").last();
  await dlg.locator(".pa-app-card[data-app='scanner'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  const jpeg = Buffer.from((await phone.evaluate(() => {
    const cv = document.createElement("canvas"); cv.width = 85; cv.height = 110;
    const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 85, 110); g.fillStyle = "#222"; g.fillRect(10, 10, 60, 8);
    return cv.toDataURL("image/jpeg");
  })).split(",")[1], "base64");
  await phone.setInputFiles("#scPick", [{ name: "p1.jpg", mimeType: "image/jpeg", buffer: jpeg }]);
  await phone.locator("#scKind").selectOption({ label: "Pay stub" });
  if (process.env.SHOT) await phone.screenshot({ path: process.env.SHOT });
  await phone.locator("#scSave").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(1);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phoneCtx.close();

  await expect.poll(() => page.evaluate(async () => (await fetchCompanionInbox()).items.length)).toBe(1);
  expect(await page.evaluate(async () => (await fetchCompanionInbox()).items[0].meta.readAs)).toBe("paystub");
  // The page's text, as OCR would give it
  await page.evaluate(stub => { window.ocrScannedPages = async () => { CaseDocs.exhibits(caseData).forEach(ex => (ex.pages || []).forEach(p => { if (!p.rawText) p.rawText = stub; })); return { pages: 1 }; }; window.aiAvailable = false; }, STUB);
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-inbox")).toContainText("Pay stub");
  await inbox.getByRole("button", { name: "Add and read in Hours and pay" }).click();
  const stubs = page.locator("dialog[open]", { hasText: "Read pay stubs" });
  await expect(stubs).toBeVisible({ timeout: 20_000 });
  await expect(stubs.locator(".ps-card [data-ps-field='gross']")).toHaveValue("1290.00");
  const ex = await page.evaluate(() => { const x = CaseDocs.exhibits(caseData)[0]; return { want: x.readerWant, done: x.readerDone, app: x.companionSource && x.companionSource.app }; });
  expect(ex).toEqual({ want: "paystub", done: "paystub", app: "scanner" });

  // No text yet: the card offers the reader chosen on the phone
  await page.evaluate(() => {
    document.querySelectorAll("dialog[open]").forEach(d => d.close());
    caseData.exhibits = [...CaseDocs.exhibits(caseData), { id: "EST", userDescription: "Scan, 1 page", readerWant: "estimate", pages: [{ rawText: "" }] }];
    normalizeCaseData(); saveCaseState(); renderAll(); setWorkspaceTab?.("exhibits");
  });
  await expect(page.locator(".doc-kind-hint", { hasText: "a repair estimate" })).toContainText("you said so on the phone");
});
