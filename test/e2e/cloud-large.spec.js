// Saving a case with many scanned pages to the cloud, and the case file: the text is made once and compressed by
// the browser, a case the server won't take says why, and Export case file downloads a file of any size.
const fs = require("fs");
const { test, expect, openApp } = require("./helpers");

// Page images that don't compress, as scans don't: `mb` MB of them over six-page exhibits
const withScans = async (page, mb) => page.evaluate(mb => {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const rand = n => { const a = new Uint8Array(n); for (let i = 0; i < n; i += 65536) crypto.getRandomValues(a.subarray(i, Math.min(n, i + 65536))); let s = ""; for (let i = 0; i < n; i += 8192) s += String.fromCharCode.apply(null, Array.from(a.subarray(i, i + 8192), b => chars.charCodeAt(b & 63))); return s; };
  startEmptyCase();
  caseData.caseInfo.caseNumber = "26-CV-0417";
  caseData.documents = Array.from({ length: Math.ceil(mb * 1024 / 600) }, (_, e) => ({ id: `Exhibit ${e + 1}`, userDescription: "A scan — señor Ñandú’s “receipt” 🧾", tags: ["Evidence"],
    pages: Array.from({ length: 6 }, (_, p) => ({ imageBase64: "data:image/jpeg;base64," + rand(100 * 1024), rawText: `Exhibit ${e + 1} page ${p + 1}` })) }));
  normalizeCaseData();
  renderAllNow();
  saveCaseState();
}, mb);

test("a case with scanned pages saves to the cloud and comes back the same", async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page);
  await withScans(page, 12);
  const before = await page.evaluate(() => { updateCaseHash(); return { text: JSON.stringify(caseData), size: JSON.stringify(caseData).length }; });
  expect(before.size).toBeGreaterThan(12_000_000);
  const t = Date.now();
  await page.click("#cloudSaveBtn");
  await expect(page.locator("body")).toContainText("Saved to the cloud.", { timeout: 60_000 });
  expect(Date.now() - t).toBeLessThan(30_000);

  // What the cloud holds is the same case, letter for letter (accents, quotes and emoji included)
  const back = await page.evaluate(async () => { const p = await fetchCloudCasePayload(); return typeof p === "string" ? p : JSON.stringify(p); });
  expect(JSON.parse(back)).toEqual(JSON.parse(before.text));

  // The two halves on their own: text of every kind, and an empty one
  const round = await page.evaluate(async () => {
    const samples = ["", "plain", "señor Ñandú’s “receipt” 🧾 \u0000 \ud83d\ude00 \n\t", "x".repeat(3_000_000) + "é"];
    const out = [];
    for (const s of samples) { const z = await compressString(s); out.push([typeof z, /^[A-Za-z0-9+/]*=*$/.test(z), (await decompressString(z)) === s]); }
    return out;
  });
  expect(round).toEqual(Array(4).fill(["string", true, true]));
});

test("a case larger than the server takes says how large it is, what it is made of and what still holds it", async ({ page, errors }) => {
  test.setTimeout(120_000);
  await openApp(page);
  // The test server takes 30 MB (start-server.js). Page images are kept apart and don't count (#1340); this case
  // has 34 MB of page text
  await withScans(page, 1);
  await page.evaluate(() => {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .";
    const rand = n => { const a = new Uint8Array(n); for (let i = 0; i < n; i += 65536) crypto.getRandomValues(a.subarray(i, Math.min(n, i + 65536))); let s = ""; for (let i = 0; i < n; i += 8192) s += String.fromCharCode.apply(null, Array.from(a.subarray(i, i + 8192), b => chars.charCodeAt(b & 63))); return s; };
    CaseDocs.exhibits(caseData)[0].pages = Array.from({ length: 340 }, () => ({ rawText: rand(100 * 1024) }));
    saveCaseState();
  });
  await page.click("#cloudSaveBtn");
  const said = page.locator(".toast, .notification, [role=alert], [role=status]").filter({ hasText: "Couldn't save to the cloud" }).first();
  await expect(said).toBeVisible({ timeout: 60_000 });
  await expect(said).toContainText(/this case is \d\d MB to send without its page images, and the server takes up to 30 MB\./);
  await expect(said).toContainText("It is still saved in this browser, and Download full backup keeps a full copy in a file.");
  await expect(said).toContainText("OPENCASE_MAX_CASE_MB");
  // Nothing was saved, and the button works again
  expect(await page.evaluate(async () => (await fetch("/api/case/load")).status)).toBe(404);
  await expect(page.locator("#cloudSaveBtn")).toBeEnabled();
  // The browser logs the refused request; that is the one error this test expects
  expect(errors.splice(0).every(e => /413|Payload Too Large/.test(e))).toBe(true);
});

test("Export case file downloads the case as a file, with its hash", async ({ page }) => {
  await openApp(page);
  await withScans(page, 4);
  const [download] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => exportCaseJSON())]);
  expect(download.suggestedFilename()).toMatch(/^case_backup_\d{4}-\d{2}-\d{2}\.json$/);
  const text = fs.readFileSync(await download.path(), "utf8");
  expect(text.length).toBeGreaterThan(4_000_000);
  const file = JSON.parse(text);
  expect(file.caseInfo.caseNumber).toBe("26-CV-0417");
  expect(file.documents[0].userDescription).toBe("A scan — señor Ñandú’s “receipt” 🧾");
  expect(file.documents[0].pages[0].imageBase64).toMatch(/^data:image\/jpeg;base64,/);
  // Indented, as before, so a person can read it
  expect(text.startsWith("{\n  ")).toBe(true);
  expect(file).toEqual(await page.evaluate(() => JSON.parse(JSON.stringify(caseData))));
  // It imports again
  expect(await page.evaluate(text => { startEmptyCase(); processCaseData(text, "the exported file"); return [caseData.caseInfo.caseNumber, CaseDocs.exhibits(caseData).length]; }, text)).toEqual(["26-CV-0417", 7]);
});
