// Find personal info: lists an SSN, a birth date and a listed name by page, and "Black out ticked" places Redact
// boxes where OCR finds them (OCR is stubbed here with word boxes)
const { test, expect, openApp, fixture } = require("./helpers");

test("finds personal info and blacks out the ticked items", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1, null, { timeout: 20_000 });
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const ex = CaseDocs.exhibits(caseData)[0];
    ex.pages[0].rawText = "Patient: Jane Roe\nDOB: 03/14/1987\nSSN 123-45-6789\nMother of Timmy Roe.";
    ex.pages[0].imageBase64 = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
    saveCaseState();
    const box = (text, x0, y0) => ({ text, bbox: { x0, y0, x1: x0 + text.length * 10, y1: y0 + 20 } });
    window.ocrPageWords = async () => ({ width: 1000, height: 1000, words: [
      box("Patient:", 50, 50), box("Jane", 150, 50), box("Roe", 200, 50),
      box("DOB:", 50, 100), box("03/14/1987", 110, 100),
      box("SSN", 50, 150), box("123-45-6789", 100, 150),
      box("Mother", 50, 200), box("of", 120, 200), box("Timmy", 150, 200), box("Roe.", 210, 200)
    ] });
  });
  await page.evaluate(() => { openPiiScan(); });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".app-dialog-title")).toHaveText("Find personal info");
  await expect(dlg).toContainText("2 found on 1 page");
  await expect(dlg.locator(".pii-scan-hit", { hasText: "123-45-6789" })).toContainText("XXX-XX-6789");
  await expect(dlg.locator(".pii-scan-hit", { hasText: "03/14/1987" })).toContainText("1987");

  // A minor's name, added to the list, is found too
  await dlg.locator(".pii-scan-terms-input").fill("Timmy Roe");
  await dlg.locator(".pii-scan-terms-input").press("Tab");
  await expect(dlg).toContainText("3 found on 1 page");
  expect(await page.evaluate(() => caseData.piiTerms)).toEqual(["Timmy Roe"]);
  await page.screenshot({ path: info.outputPath("pii-scan.png") });

  await dlg.getByRole("button", { name: "Tick all", exact: true }).click();
  await dlg.locator(".pii-scan-hit", { hasText: "03/14/1987" }).locator("input").uncheck();
  await dlg.getByRole("button", { name: "Black out ticked" }).click();
  await expect(dlg.locator(".pii-scan-status")).toContainText("Added 2 redactions on 1 page.");
  const notes = await page.evaluate(() => {
    const ex = CaseDocs.exhibits(caseData)[0];
    return { boxes: ex.pages[0].annotations.filter(a => a.type === "redact" && a.pii).map(a => [a.x, a.y]), basis: ProductionExport.redactionOf(ex).basis };
  });
  expect(notes.boxes).toEqual([[0.098, 0.148], [0.148, 0.198]]);
  expect(notes.basis).toBe("Personal identifiers (privacy rule)");
  await expect(dlg).toContainText("2 redactions already");

  // Doing it again doesn't add the same boxes twice
  await dlg.getByRole("button", { name: "Tick all", exact: true }).click();
  await dlg.locator(".pii-scan-hit", { hasText: "03/14/1987" }).locator("input").uncheck();
  await dlg.getByRole("button", { name: "Black out ticked" }).click();
  await expect(dlg.locator(".pii-scan-status")).toContainText("Added 0 redactions");
  await dlg.getByRole("button", { name: "Done" }).click();
});
