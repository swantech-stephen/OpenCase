// Correspondence log (issue #174): an entry with an agreed extension moves the request's due date, and the
// conference certificate is drafted from the log
const { test, expect, openApp } = require("./helpers");

test("log a conference, extend a request and draft the certificate", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.documentRequests.push({ id: "r1", servedBy: caseData.caseInfo.partyRole === "defendant" ? "plaintiff" : "defendant", number: 1, text: "All leases.", response: "" });
    saveCaseState(); renderAll();
  });
  await page.locator("details.menu summary", { hasText: "Discovery & court" }).click();
  await page.getByRole("button", { name: /Correspondence and conferences/ }).click();
  const form = page.locator(".corr-form");
  await form.locator('input[name="date"]').fill("2026-06-01");
  await form.locator('select[name="type"]').selectOption("conference");
  await form.locator('select[name="method"]').selectOption("Phone call");
  await form.locator('input[name="with"]').fill("Ms. Wolf");
  await form.locator('input[name="topic"]').fill("late responses");
  await form.locator('input[name="req"]').first().check();
  await form.locator('input[name="extendedTo"]').fill("2026-07-15");
  await form.getByRole("button", { name: "Add entry" }).click();
  await expect(page.locator(".corr-entry")).toHaveCount(1);
  await expect(page.locator(".corr-entry")).toContainText("extended to 2026-07-15");
  expect(await page.evaluate(() => caseData.documentRequests[0].extendedTo)).toBe("2026-07-15");

  // Editing after a redraw (the form must survive it)
  await page.locator(".corr-entry").getByRole("button", { name: "Edit" }).click();
  await page.locator('.corr-form input[name="topic"]').fill("late and incomplete responses");
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(page.locator(".corr-entry")).toContainText("late and incomplete responses");
  await expect(page.locator(".corr-entry")).toHaveCount(1);

  await page.getByRole("button", { name: "Make conference certificate" }).click();
  const draft = await page.evaluate(() => ({ title: caseData.drafts[0].title, html: caseData.drafts[0].html || caseData.drafts[0].content || "" }));
  expect(draft.title).toBe("Certificate of Good-Faith Conference");
  expect(draft.html).toMatch(/On 2026-06-01, counsel .*Ms\. Wolf.*late and incomplete responses/);
  // Someone representing themselves is named, not called "counsel"
  const proSe = await page.evaluate(() => {
    caseData.caseInfo.filingParty = FILING_PARTY.SELF;
    caseData.caseInfo.plaintiff = caseData.caseInfo.plaintiff || "Jane Roe";
    caseData.caseInfo.defendant = caseData.caseInfo.defendant || "Acme LLC";
    makeConferenceCertificate();
    return caseData.drafts[0].html || "";
  });
  expect(proSe).toMatch(/On 2026-06-01, (?!counsel )[^,]+ conferred with Ms\. Wolf by phone call/);

  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForFunction(() => window.caseData && caseData.documentRequests?.length === 1, null, { timeout: 20_000 });
  expect(await page.evaluate(() => (caseData.correspondence || []).length)).toBe(1);
});
