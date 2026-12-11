// Prepare for filing (issue #219): checks the draft, ticks the exhibits it cites, and the server builds one
// bookmarked PDF/A with a cover sheet per exhibit; a small size limit splits it into a zip of parts.
const { test, expect, openApp, fixture } = require("./helpers");
const { PDFDocument, PDFName } = require("pdf-lib");
const fs = require("fs");

test("prepare a motion with its cited exhibit as one filing PDF", async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page);
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2 && originalsOf(CaseDocs.exhibits(caseData)[0]).length, null, { timeout: 20_000 });
  await page.evaluate(() => {
    caseData.caseInfo = { ...(caseData.caseInfo || {}), caseNumber: "24-CV-100" };
    createDraft("motion", "Motion to Compel", "<p>Civil Action No. 24-CV-100</p><p>MOTION TO COMPEL</p><p>See Exhibit 1.</p><p>Respectfully submitted,</p><p>/s/ Jane Doe</p>");
  });
  await page.locator("#pleadingModal").getByRole("button", { name: "Prepare for filing" }).click();
  const dlg = page.locator(".app-dialog", { hasText: "Prepare for filing" });
  await expect(dlg.locator(".filing-checks .is-ok")).toHaveCount(2);
  await expect(dlg.locator(".filing-checks .is-missing")).toContainText(["Certificate of service", "Proposed order"]);
  await expect(dlg.locator("input[data-ex='0']")).toBeChecked();
  await expect(dlg.locator("input[data-ex='1']")).not.toBeChecked();

  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 90_000 }), dlg.getByRole("button", { name: "Build filing PDF" }).click()]);
  expect(download.suggestedFilename()).toBe("Motion to Compel - 24-CV-100.pdf");
  const doc = await PDFDocument.load(fs.readFileSync(await download.path()));
  const titles = [];
  let item = doc.catalog.lookup(PDFName.of("Outlines")).lookup(PDFName.of("First"));
  while (item) { titles.push(item.lookup(PDFName.of("Title")).decodeText()); item = item.lookup(PDFName.of("Next")); }
  expect(titles[0]).toBe("Motion to Compel");
  expect(titles[1]).toMatch(/^Exhibit 1/);
  expect(doc.getPageCount()).toBeGreaterThanOrEqual(3);
  expect(doc.catalog.get(PDFName.of("OutputIntents"))).toBeTruthy();
  await expect(page.locator(".toast").last()).toContainText("Filing PDF ready");

  // The format choices are saved for the case
  expect(await page.evaluate(() => caseData.filingProfile.maxMB)).toBe(10);
});
