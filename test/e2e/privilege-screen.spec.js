// Privilege check (#203): Produce evidence stops on an exhibit that may be privileged; reviewing it withholds one
// and clears the other, and the next download goes ahead with a slip sheet and the privilege log
const { execFileSync } = require("child_process");
const fs = require("fs");
const { test, expect, openApp, fixture } = require("./helpers");

test("flags possibly privileged exhibits before producing them", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const [a, b] = CaseDocs.exhibits(caseData);
    a.pages[1].rawText = "PRIVILEGED AND CONFIDENTIAL. Attorney-client communication seeking legal advice.";
    b.pages[0].rawText = "Notes from my call with Ann Lawyer about the lease.";
    People.add(caseData, { name: "Ann Lawyer", role: "Counsel" });
    saveCaseState();
  });
  const download = () => page.locator(".app-dialog button", { hasText: "Download zip" }).click();

  // The first try stops on both exhibits
  await page.evaluate(() => { exportEvidenceZip(); });
  await download();
  const warn = page.locator("dialog[open]").last();
  await expect(warn.locator(".app-dialog-title")).toHaveText("2 exhibits may be privileged");
  await expect(warn).toContainText("“attorney-client” (Pg 2)");
  await expect(warn).toContainText("counsel Ann Lawyer (Pg 1)");
  await warn.getByRole("button", { name: "Review them" }).click();

  // Review: withhold the first, clear the second
  const check = page.locator("dialog[open]").last();
  await expect(check.locator(".app-dialog-title")).toHaveText("Privilege check");
  await expect(check.locator(".privilege-screen-snippet").first()).toContainText("Pg 2: PRIVILEGED AND CONFIDENTIAL");
  await check.locator(".privilege-screen-item", { hasText: "Exhibit 1" }).getByRole("button", { name: "Withhold" }).click();
  await check.locator(".privilege-screen-item", { hasText: "Exhibit 2" }).getByRole("button", { name: "Not privileged" }).click();
  await expect(check).toContainText("Every flag has been reviewed.");
  await expect(check.locator(".privilege-screen-item", { hasText: "Exhibit 1" })).toContainText("Withheld");
  await check.getByRole("button", { name: "Done" }).click();

  // The next download goes ahead: a slip sheet for the withheld one, and the privilege log
  await page.evaluate(() => { exportEvidenceZip(); });
  const [file] = await Promise.all([page.waitForEvent("download"), download()]);
  const zip = info.outputPath("p.zip");
  await file.saveAs(zip);
  const names = execFileSync("unzip", ["-Z1", zip]).toString().trim().split("\n").sort();
  expect(names).toContain("Privilege log.csv");
  expect(names.some(n => /Exhibit 1 .*withheld/i.test(n))).toBe(true);
  expect(names.some(n => /Exhibit 2 - notes\.txt$/.test(n))).toBe(true);
  expect(fs.existsSync(zip)).toBe(true);
});
