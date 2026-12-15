// Languages (issue #310): switch the screen to Spanish and back, it stays after a reload, case content is left
// alone, and a document page gets an unofficial translation beside the original.
const { test, expect, openApp } = require("./helpers");

test("switch the screen to Spanish, translate a page, and switch back", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("selfRepresented"));
  await page.waitForTimeout(300);
  const newDoc = page.locator("summary", { hasText: /^New document$/ });
  await expect(newDoc).toBeVisible();

  await page.selectOption("#languageSelect", "es");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.locator("summary", { hasText: /^Documento nuevo$/ })).toBeVisible();
  await expect(page.locator(".court-language-note")).toBeAttached();
  await expect(page.locator(".court-language-note")).not.toHaveAttribute("hidden", "");

  // Case content stays in its own words
  const caption = await page.evaluate(() => caseData.caseInfo.plaintiff || "");
  if (caption) await expect(page.locator("body")).toContainText(caption.split(",")[0]);

  // It stays after a reload
  await page.reload();
  await page.waitForFunction(() => window.caseData && document.documentElement.lang === "es");
  await expect(page.locator("summary", { hasText: /^Documento nuevo$/ })).toBeVisible();

  // A page gets an unofficial translation, kept beside the original
  await page.route(/localhost:1234/, async route => {
    const url = route.request().url();
    if (url.endsWith("/models")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[{"id":"google/gemma-4-e4b"}]}' });
    const reply = JSON.stringify({ translation: "TRADUCCIÓN DE PRUEBA", sourceLanguage: "English" });
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: `data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\ndata: [DONE]\n\n` });
  });
  const at = await page.evaluate(() => {
    const list = CaseDocs.exhibits(caseData);
    const i = list.findIndex(ex => (ex.pages || []).some(p => String(p.rawText || "").trim()));
    return { i, p: list[i].pages.findIndex(p => String(p.rawText || "").trim()), text: list[i].pages.find(p => String(p.rawText || "").trim()).rawText };
  });
  await page.evaluate(({ i, p }) => openPageViewer("exhibit", i, p), at);
  await page.locator("dialog.page-viewer").getByRole("button", { name: /Traducir \(no oficial\)/ }).click();
  const box = page.locator(".page-translate");
  await expect(box.locator(".translation-note")).toContainText("Traducción no oficial");
  await box.getByRole("button", { name: "Traducir" }).click();
  await expect(box).toContainText("TRADUCCIÓN DE PRUEBA");
  const kept = await page.evaluate(({ i, p }) => { const pg = CaseDocs.exhibits(caseData)[i].pages[p]; return { raw: pg.rawText, es: pg.translations.es.text }; }, at);
  expect(kept).toEqual({ raw: at.text, es: "TRADUCCIÓN DE PRUEBA" });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  // Back to English restores the original wording
  await page.selectOption("#languageSelect", "en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("summary", { hasText: /^New document$/ })).toBeVisible();
  await expect(page.locator(".court-language-note")).toBeHidden();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("the Spanish screen fits a phone", async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => loadSampleMatter("selfRepresented"));
    await page.evaluate(() => setLanguage("es"));
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(390);
  });
});
