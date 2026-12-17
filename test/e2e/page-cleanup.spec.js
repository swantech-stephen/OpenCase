// Clean up bad scans (#633): a tilted, faint scan on a dark scanner bed is turned straight, cropped and sharpened in
// the browser, read again, compared, used and put back; the agent tool leaves cleaned copies as suggestions.
const { test, expect, openApp } = require("./helpers");

const CLEAN = "The lease required thirty days written notice before any lockout.";

async function start(page) {
  await openApp(page);
  await page.evaluate(() => {
    // A faint page of text lines, tilted 3 degrees, on a dark scanner bed
    const c = document.createElement("canvas");
    c.width = 700; c.height = 900;
    const x = c.getContext("2d");
    x.fillStyle = "#333"; x.fillRect(0, 0, 700, 900);
    x.save(); x.translate(350, 450); x.rotate(3 * Math.PI / 180);
    x.fillStyle = "#c8c8c8"; x.fillRect(-280, -380, 560, 760);
    x.fillStyle = "#8a8a8a";
    for (let y = -340; y < 340; y += 22) x.fillRect(-240, y, 380 + ((y * 7) % 100), 7);
    x.restore();
    const img = c.toDataURL("image/png");
    startEmptyCase();
    caseData.exhibits = [{ id: "Exhibit 1", name: "lease-scan.pdf", pages: [
      { imageBase64: img, rawText: "Th3 1ea5e r3qu!r3d th!rty d@ys ~~ ## %% |||", textSource: "ocr", sourceFile: "lease-scan.pdf (Pg 1)" },
      { imageBase64: img, rawText: "Tw0 ~~ ## %% |||", textSource: "ocr", sourceFile: "lease-scan.pdf (Pg 2)" }
    ] }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  // OCR in the browser loads a large library; the read is stubbed so the test checks the cleanup itself
  await page.evaluate(t => { window.ocrImageText = async () => t; }, CLEAN);
}

test("a crooked faint scan is cleaned up from the page viewer, read again, used and put back", async ({ page }) => {
  await start(page);
  await page.evaluate(() => openPageViewer("exhibit", 0, 0));
  await page.locator('dialog.page-viewer [data-pv="cleanup"]').click();
  const box = page.locator("#pageCleanupBox");
  await box.getByRole("button", { name: "Clean up and re-read" }).click();
  await expect(box.locator(".pcl-compare img")).toHaveCount(2);
  const caption = box.locator("figcaption").nth(1);
  await expect(caption).toContainText("Straightened");
  await expect(caption).toContainText("Cropped to the page");
  await expect(caption).toContainText("Raised contrast");
  await expect(box.locator(".pcl-text")).toContainText("thirty days written notice");
  const tilt = await page.evaluate(() => CaseDocs.exhibits(caseData)[0].pages[0].cleanupSuggestion.steps.find(s => s.startsWith("Straightened")));
  expect(Number(tilt.match(/[\d.]+/)[0])).toBeGreaterThan(2);
  expect(Number(tilt.match(/[\d.]+/)[0])).toBeLessThan(4);
  if (process.env.SHOT) await page.locator(".app-dialog", { has: box }).screenshot({ path: process.env.SHOT });

  const before = await page.evaluate(() => CaseDocs.exhibits(caseData)[0].pages[0].imageBase64);
  await box.getByRole("button", { name: "Use the cleaned page" }).click();
  const used = await page.evaluate(() => { const p = CaseDocs.exhibits(caseData)[0].pages[0]; return { jpeg: p.imageBase64.startsWith("data:image/jpeg"), text: p.rawText, kept: p.cleanupOriginal.imageBase64.length }; });
  expect(used).toEqual({ jpeg: true, text: CLEAN, kept: before.length });
  await box.getByRole("button", { name: "Put the original back" }).click();
  const back = await page.evaluate(() => { const p = CaseDocs.exhibits(caseData)[0].pages[0]; return { same: p.imageBase64, text: p.rawText, orig: !!p.cleanupOriginal }; });
  expect(back.same).toBe(before);
  expect(back.text).toContain("Th3 1ea5e");
  expect(back.orig).toBe(false);
});

test("the agent tool cleans up poorly read pages as suggestions listed in Poorly read pages", async ({ page }) => {
  await start(page);
  const ctx = "({ claimEdit: () => null, fail: error => ({ result: { error } }) })";
  const r = await page.evaluate(async c => (await AgentTools.call("clean_up_pages", { document: "lease-scan" }, eval(c))).result, ctx);
  expect(r.cleaned).toHaveLength(2);
  expect(r.cleaned[0]).toMatchObject({ accepted: false, text: CLEAN });
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[0].pages[0].rawText)).toContain("Th3");
  await page.locator(".menu-item", { hasText: "Poorly read pages" }).evaluate(b => b.click());
  const box = page.locator("#ocrQualityBox");
  await expect(box.locator(".ocrq-sub")).toContainText("Cleaned-up scans to check (2)");
  await box.getByRole("button", { name: "Use the cleaned page" }).first().click();
  await expect(box.locator(".ocrq-sub")).toContainText("(1)");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[0].pages[0].rawText)).toBe(CLEAN);
});
