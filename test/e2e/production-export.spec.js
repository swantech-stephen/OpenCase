// More → Produce evidence: a zip of the original files named by Bates range, or Bates-stamped PDFs, plus an index
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const { test, expect, openApp, fixture } = require("./helpers");

async function produce(page, info, name, format) {
  await page.evaluate(() => { exportEvidenceZip(); });
  await expect(page.locator(".production-row input[data-index]")).toHaveCount(2);
  if (format) await page.check(`input[name="productionFormat"][value="${format}"]`);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator(".app-dialog button", { hasText: "Download zip" }).click()
  ]);
  const zip = info.outputPath(`${name}.zip`);
  await download.saveAs(zip);
  const out = info.outputPath(name);
  execFileSync("unzip", ["-q", zip, "-d", out]);
  const read = file => fs.readFileSync(path.join(out, file));
  return { files: fs.readdirSync(out).sort(), read };
}

test("produces the originals named by Bates range, or Bates-stamped PDFs", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => { caseData.batesConfig = { prefix: "PLTF-", startNumber: 1, digits: 6 }; });

  // Originals (the default): the uploaded files, byte for byte
  const originals = await produce(page, info, "originals");
  expect(originals.files).toEqual(["PLTF-000001-000002 Exhibit 1 - medical.pdf", "PLTF-000003 Exhibit 2 - notes.txt", "Production index.csv"]);
  expect(originals.read(originals.files[0]).equals(fs.readFileSync(fixture("medical.pdf")))).toBe(true);
  expect(originals.read(originals.files[1]).equals(fs.readFileSync(fixture("notes.txt")))).toBe(true);
  expect(originals.read(originals.files[2]).toString()).toMatch(/\nPLTF-000001,PLTF-000002,Exhibit 1,2,original,/);

  // Both: the stamped copy sits next to the original
  const both = await produce(page, info, "both", "both");
  expect(both.files).toEqual([
    "PLTF-000001-000002 Exhibit 1 - medical (Bates-stamped).pdf", "PLTF-000001-000002 Exhibit 1 - medical.pdf",
    "PLTF-000003 Exhibit 2 - notes (Bates-stamped).pdf", "PLTF-000003 Exhibit 2 - notes.txt", "Production index.csv"
  ]);
  const stamped = both.read(both.files[0]).toString("latin1");
  expect(stamped.startsWith("%PDF-1.4")).toBe(true);
  expect(stamped).toContain("/Subtype /Image");
  expect(stamped).toContain("(PLTF-000002) Tj");

  // An exhibit with no stored original falls back to a stamped PDF of its pages
  await page.evaluate(() => { CaseDocs.exhibits(caseData)[1].pages.forEach(p => { delete p.original; }); });
  const fallback = await produce(page, info, "fallback");
  expect(fallback.files).toEqual(["PLTF-000001-000002 Exhibit 1 - medical.pdf", "PLTF-000003 Exhibit 2 - notes.pdf", "Production index.csv"]);
  expect(fallback.read(fallback.files[1]).toString("latin1")).toContain("(PLTF-000003) Tj");
  await expect(page.locator("body")).toContainText("No stored original for Exhibit 2");
});
