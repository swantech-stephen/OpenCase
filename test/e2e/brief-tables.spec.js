// Table of authorities and contents (#601): the editor's Tables button lists the headings and every case,
// statute and rule with the page it's on, and pressing it again replaces the tables instead of adding more.
const { test, expect, openApp } = require("./helpers");

test("Tables puts a table of contents and authorities in the brief, and updates them in place", async ({ page }) => {
  await openApp(page);
  const filler = "The facts are set out in the record and are not in dispute between the parties here. ".repeat(14);
  await page.evaluate(({ filler }) => {
    startEmptyCase();
    caseData.documents = [{ id: "ev1", tags: ["evidence"], userDesc: "Text messages, March 2025", pages: [{ rawText: "hi" }] }];
    normalizeCaseData(); saveCaseState(); renderAll();
    createDraft("brief", "Brief in support", [
      "<h2>I. INTRODUCTION</h2>",
      `<p>See Smith v. Jones, 123 F.3d 456, 460 (11th Cir. 2000). Summary judgment is proper under Fed. R. Civ. P. 56(a). He texted first (Ex. 1 at 1).</p>`,
      ...Array.from({ length: 6 }, () => `<p>${filler}</p>`),
      "<p><strong>II. ARGUMENT</strong></p>",
      "<p>Under O.C.G.A. § 9-11-56 and 42 U.S.C. § 1983, the claim fails. Smith, 123 F.3d at 462. Id. at 463. See also Exhibit 7.</p>"
    ].join(""));
  }, { filler });
  await expect(page.locator("#pleadingModal")).toBeVisible();
  await page.getByRole("button", { name: "Tables", exact: true }).click();
  const block = page.locator("#pleadingPaper .toa-block");
  await expect(block).toHaveCount(1);
  await expect(block).toContainText("TABLE OF CONTENTS");
  await expect(block).toContainText("I. INTRODUCTION");
  await expect(block).toContainText("II. ARGUMENT");
  await expect(block.locator(".toa-level-1")).toHaveCount(2);
  const smith = block.locator(".toa-line", { hasText: "Smith v. Jones" });
  await expect(smith.locator("em")).toHaveText("Smith v. Jones");
  // Cited on page 1, and the short form on a later page counts too
  await expect(smith.locator(".toa-page")).toHaveText(/^1, [2-9]$/);
  await expect(block.locator(".toa-group")).toHaveText(["Cases", "Statutes", "Rules"]);
  await expect(block.locator(".toa-line", { hasText: "42 U.S.C. § 1983" })).toHaveCount(1);
  // The index of exhibits: what each one is, and the one the case doesn't have
  await expect(block).toContainText("INDEX OF EXHIBITS");
  await expect(block.locator(".toa-line", { hasText: "Exhibit 1: Text messages, March 2025" }).locator(".toa-page")).toHaveText("1");
  await expect(block.locator(".toa-line.toa-missing")).toContainText("Exhibit 7 (not in the case)");
  if (process.env.SHOT) await page.locator("#pleadingPaper").screenshot({ path: process.env.SHOT });

  await page.getByRole("button", { name: "Tables", exact: true }).click();
  await expect(page.locator("#pleadingPaper .toa-block")).toHaveCount(1);
  const saved = await page.evaluate(() => caseData.drafts.find(d => d.id === activeDraftId).html);
  expect(saved.match(/data-toa="1"/g)).toHaveLength(1);

  // The agent tool reads the same tables
  const listed = await page.evaluate(async () => (await AgentTools.get("brief_tables").run({}, { caseData, claimEdit: () => null, fail: e => ({ error: e }) })).result);
  expect(listed).toContain("Fed. R. Civ. P. 56 .... 1");
});
