// OCR (#115): scanned pages get their text at upload (in the browser, with tesseract.js), marked as OCR; the
// document's button and the agent's read_scanned_pages do the same on request
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

// A "scan": an image of typed text, with no text layer
async function scanPng(page, lines) {
  const b64 = await page.evaluate(lines => {
    const c = document.createElement("canvas");
    c.width = 1100; c.height = 160 + lines.length * 70;
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#000"; g.font = "40px serif";
    lines.forEach((l, i) => g.fillText(l, 60, 110 + i * 70));
    return c.toDataURL("image/png").split(",")[1];
  }, lines);
  return { name: "scan.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") };
}

test("a scanned page is read by OCR at upload, and search finds its words", async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page, { ocr: true });
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", await scanPng(page, ["INTERROGATORY NO. 3:", "State the address of the straw house."]));
  await page.waitForFunction(() => CaseDocs.exhibits(caseData)[0]?.pages?.[0]?.ocr, null, { timeout: 90_000 });
  const p = await page.evaluate(() => CaseDocs.exhibits(caseData)[0].pages[0]);
  expect(p.rawText).toMatch(/INTERROGATORY NO\. 3/);
  expect(p.rawText).toMatch(/straw house/);
  expect(p.ocr.confidence).toBeGreaterThan(60);
  await expect(page.locator(".toast, #toast, [role=status]").filter({ hasText: "OCR read 1 scanned page" }).first()).toBeVisible();
  // The agent's read_document says the text came from OCR
  const read = await page.evaluate(() => DiscoveryAudit.readPages(CaseDocs.exhibits(caseData)[0]).text);
  expect(read).toMatch(/--- PAGE 1 --- \(read by OCR, \d+% confidence\)\nINTERROGATORY NO\. 3/);
});

test("with OCR at upload off, the button and the agent read scanned pages on request", async ({ page }) => {
  test.setTimeout(120_000);
  const model = await fakeModel(page);
  await openApp(page);                      // auto-OCR off
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", await scanPng(page, ["The wolf blew the house down."]));
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => DiscoveryAudit.readPages(CaseDocs.exhibits(caseData)[0]).text)).toContain("OCR hasn't read yet; use read_scanned_pages");
  await expect(page.getByRole("button", { name: "Read scanned page" })).toBeVisible();

  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = n => n === 0 ? sse.toolCalls([["read_scanned_pages", { document: "Exhibit 1" }]]) : sse.text("It says the wolf blew the house down.");
  await page.fill("#chatInput", "what does exhibit 1 say?");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 90_000 });
  await expect(page.locator("#chatMessages .chat-step")).toHaveText([/^Read 1 scanned page with OCR in Exhibit 1/]);
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[0].pages[0].rawText)).toMatch(/wolf blew the house down/);
  await expect(page.getByRole("button", { name: "Read scanned page" })).toHaveCount(0);
});
