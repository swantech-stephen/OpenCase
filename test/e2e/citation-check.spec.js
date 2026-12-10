// Citation checker (issue #211): citations in a draft are checked against CourtListener (a stand-in here), a
// made-up case is flagged, and exporting asks first.
const { test, expect, openApp } = require("./helpers");

test("a made-up citation is flagged and the export asks first", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    createDraft("motion", "Motion to Compel", "<p>See Smith v. Jones, 200 Ga. App. 456 (1990); Doe v. Roe, 999 Ga. App. 1 (2001); O.C.G.A. § 9-11-37.</p>");
    window.__exports = 0;
    window.exportPleadingToPDF = () => { window.__exports++; };
  });
  await page.locator("#pleadingModal").getByRole("button", { name: "Check citations" }).click();
  const dlg = page.locator(".app-dialog", { hasText: "Citation check" });
  await expect(dlg.locator(".citation-finding.is-found")).toContainText("200 Ga. App. 456");
  await expect(dlg.locator(".citation-finding.is-not_found")).toContainText("Doe v. Roe, 999 Ga. App. 1");
  await expect(dlg.locator(".citation-finding.is-statute")).toContainText("in the law library");
  await expect(dlg.locator(".citation-finding.is-found a")).toHaveAttribute("href", /\/opinion\/1\/smith-v-jones\//);
  await dlg.getByRole("button", { name: "Close" }).click();
  expect(await page.evaluate(() => caseData.drafts[0].citationCheck.flagged)).toBe(1);

  await page.locator("#pleadingModal").getByRole("button", { name: "Print / Save PDF" }).click();
  const gate = page.locator(".app-dialog", { hasText: "Check these citations first" });
  await expect(gate).toContainText("1 citation may be wrong");
  await gate.getByRole("button", { name: "Fix them" }).click();
  expect(await page.evaluate(() => window.__exports)).toBe(0);

  await page.locator("#pleadingModal").getByRole("button", { name: "Print / Save PDF" }).click();
  await gate.getByRole("button", { name: "Export anyway" }).click();
  await expect.poll(() => page.evaluate(() => window.__exports)).toBe(1);

  // Fixed: the export goes straight through
  await page.evaluate(() => { document.getElementById("pleadingPaper").innerHTML = "<p>See Smith v. Jones, 200 Ga. App. 456 (1990).</p>"; });
  await page.locator("#pleadingModal").getByRole("button", { name: "Print / Save PDF" }).click();
  await expect.poll(() => page.evaluate(() => window.__exports)).toBe(2);

  // The agent's tool
  const out = await page.evaluate(() => executeChatTool("check_citations", { document: "Motion to Compel" }));
  expect(out.citations.map(c => c.status)).toEqual(["found"]);
  expect(out.citations[0].caseFound).toBe("Smith v. Jones (1990)");
});
