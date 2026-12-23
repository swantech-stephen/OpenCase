// Free Law Project tools (#77), against stand-in Doctor and eyecite services started by start-server.js:
// the bad-redaction check on PDF originals, legal citations found across documents, and .wpd text read by Doctor
const { test, expect, openApp, fixture } = require("./helpers");

test("checks PDFs for bad redactions, finds legal citations and reads a WordPerfect file through Doctor", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [
    { name: "medical.pdf", mimeType: "application/pdf", buffer: require("fs").readFileSync(fixture("medical.pdf")) },
    { name: "brief.txt", mimeType: "text/plain", buffer: Buffer.from("As held in Smith v. Jones, 123 Ga. App. 456 (1990), the duty applies.") },
    { name: "letter.wpd", mimeType: "application/octet-stream", buffer: Buffer.from("\xffWPC binary WordPerfect bytes", "latin1") }
  ]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 3, null, { timeout: 30_000 });
  const wpd = await page.evaluate(() => CaseDocs.exhibits(caseData).find(e => e.name === "letter.wpd").pages[0].rawText);
  expect(wpd).toBe("Text read by Doctor from a WordPerfect file.");

  await page.locator("details.menu summary", { hasText: "Evidence" }).click();
  await page.getByRole("button", { name: /Check for bad redactions/ }).click();
  const dialog = page.locator("dialog[open]");
  await expect(dialog).toContainText("1 of 1 PDF has text still under a black box");
  await expect(dialog.locator(".freelaw-findings")).toContainText("Exhibit 1, Pg 1");
  await expect(dialog.locator(".freelaw-findings")).toContainText("SSN 123-45-6789");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[0].redactionCheck.findings)).toBe(1);
  await dialog.getByRole("button", { name: "Close" }).click();

  await page.locator("details.menu summary", { hasText: "Evidence" }).click();
  await page.getByRole("button", { name: /Find legal citations/ }).click();
  const cites = page.locator("dialog[open]");
  const link = cites.locator(".freelaw-citations a");
  await expect(link).toHaveText("Smith v. Jones, 123 Ga. App. 456 (1990)");
  expect(await link.getAttribute("href")).toContain("courtlistener.com");
  await expect(cites.locator(".freelaw-places")).toContainText("Exhibit 2, Pg 1");
});

test("on a server without the Free Law service, both tools say it isn't set up", async ({ page }) => {
  await page.route("**/api/freelaw/status", route => route.fulfill({ json: { doctor: false, citations: false } }));
  await openApp(page);
  for (const [run, what] of [["checkBadRedactions", "The redaction check"], ["findLegalCitations", "The citation finder"]]) {
    await page.evaluate(name => { window[name](); }, run);
    const dialog = page.locator("dialog.app-dialog[open]");
    await expect(dialog).toContainText("Not set up on this server");
    await expect(dialog).toContainText(`${what} runs in a Free Law Project service`);
    await dialog.getByRole("button", { name: "OK" }).click();
    await expect(dialog).toHaveCount(0);
  }
});
