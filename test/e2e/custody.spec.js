// Chain of custody and authentication (issue #223): a captured web page gets a custody log, a checksum check, a
// custody report and a 902(13)-style certification filled in from its capture record.
const { test, expect, openApp } = require("./helpers");

const WEB = `http://127.0.0.1:${(Number(process.env.E2E_PORT) || 8799) + 5}`;

test("a captured web page: custody log, checksum check, report and certification", async ({ page }) => {
  test.setTimeout(90_000);
  await openApp(page);
  await page.goto("about:blank");
  await page.goto(`/#capture=${encodeURIComponent(WEB + "/post")}`);
  await page.locator(".app-dialog", { hasText: "Capture a web page" }).getByRole("button", { name: "Capture" }).click();
  await page.waitForFunction(() => CaseDocs.exhibits(caseData)[0]?.capture?.files?.length === 5, null, { timeout: 60_000 });
  await page.evaluate(() => { caseData.caseInfo = { ...caseData.caseInfo, jurisdiction: "US" }; saveCaseState(); });

  await page.locator("details.menu summary", { hasText: "Evidence" }).click();
  await page.getByRole("button", { name: /^Custody and authentication/ }).click();
  const dlg = page.locator(".app-dialog", { hasText: "Chain of custody" });
  await expect(dlg.locator(".custody-log")).toContainText("Web page captured by the server");
  await expect(dlg.locator(".custody-log")).toContainText(`${WEB}/post`);
  await expect(dlg.locator(".custody-log code").first()).toHaveText(/^[0-9a-f]{64}$/);

  await dlg.getByRole("button", { name: "Check checksums" }).click();
  await expect(dlg.locator(".custody-log")).toContainText("Checksum checked: unchanged");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[0].custody.map(c => c.ok))).toEqual([true, true, true, true, true]);

  await expect(dlg.locator(".custody-kind")).toHaveValue("electronic");
  await dlg.getByRole("button", { name: "Draft declaration" }).click();
  await expect.poll(() => page.evaluate(() => caseData.drafts[0]?.title)).toBe("Certification of Electronic Records (Exhibit 1)");
  const decl = await page.evaluate(() => caseData.drafts[0].html);
  expect(decl).toContain("captured by the SuperSuit server");
  expect(decl).toContain("902(13) and 902(14)");
  expect(decl).toContain("matched the value recorded");
  expect(decl).toContain("28 U.S.C. § 1746");

  // The declaration opened in the editor; open the dialog again from there
  page.evaluate(() => openCustody());
  await page.locator(".app-dialog", { hasText: "Chain of custody" }).getByRole("button", { name: "Custody report", exact: true }).click();
  await expect.poll(() => page.evaluate(() => caseData.drafts[0]?.title)).toBe("Chain of Custody Report: Exhibit 1");
  const report = await page.evaluate(() => caseData.drafts[0].html);
  expect(report).toContain("Checksum checked: unchanged");
  expect(report).toMatch(/<td[^>]*>[0-9a-f]{64}<\/td>/);
});
