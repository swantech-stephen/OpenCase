// More → Produce evidence: a zip of Bates-stamped PDFs, one per exhibit, plus an index
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const { test, expect, openApp, fixture } = require("./helpers");

test("produces the chosen evidence as Bates-stamped PDFs in a zip", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => { caseData.batesConfig = { prefix: "PLTF-", startNumber: 1, digits: 6 }; });

  await page.evaluate(() => { exportEvidenceZip(); });
  await expect(page.locator(".production-row input[data-index]")).toHaveCount(2);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator(".app-dialog button", { hasText: "Download zip" }).click()
  ]);
  const zip = info.outputPath("production.zip");
  await download.saveAs(zip);
  const out = info.outputPath("unzipped");
  execFileSync("unzip", ["-q", zip, "-d", out]);
  const files = fs.readdirSync(out).sort();
  expect(files).toEqual(["PLTF-000001-000002 Exhibit 1 - medical.pdf", "PLTF-000003 Exhibit 2 - notes.pdf", "Production index.csv"]);

  const medical = fs.readFileSync(path.join(out, files[0])).toString("latin1");
  expect(medical.startsWith("%PDF-1.4")).toBe(true);
  expect(medical).toContain("/Subtype /Image");
  expect(medical).toContain("(PLTF-000002) Tj");
  const notes = fs.readFileSync(path.join(out, files[1])).toString("latin1");
  expect(notes).toContain("(PLTF-000003) Tj");
  expect(fs.readFileSync(path.join(out, files[2]), "utf8")).toMatch(/^Bates start,Bates end,Exhibit/);
});
