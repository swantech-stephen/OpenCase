// Redaction (#119): a Redact box drawn in the page viewer is blacked out in the production (never the original or
// that page's text), the privilege log lists the redacted pages, and the response says so
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const { test, expect, openApp, fixture } = require("./helpers");

test("draw a redaction, then produce: a PDF with it burned in, and a privilege log row", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => { caseData.batesConfig = { prefix: "PLTF-", startNumber: 1, digits: 6 }; });

  // Draw a redaction on page 2 of Exhibit 1 in the page viewer
  await page.evaluate(() => openPageViewer("exhibit", 0, 1));
  const viewer = page.locator("dialog").filter({ has: page.locator(".pv-stage") });
  await viewer.locator('[data-pv="annotate"]').click();
  await viewer.locator('[data-ann-tool="redact"]').click();
  const img = viewer.locator(".pv-stage img").first();
  await expect(img).toBeVisible();
  const box = await img.boundingBox();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.45, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press("Escape");
  const red = await page.evaluate(() => CaseDocs.exhibits(caseData)[0].pages[1].annotations.filter(a => a.type === "redact"));
  expect(red).toHaveLength(1);
  expect(red[0].w).toBeGreaterThan(0.4);

  // The privilege log shows it; give the basis and a description
  await page.evaluate(() => { openPrivilegeLog(); });
  const entry = page.locator(".privilege-entry").first();
  await expect(entry).toContainText("Redacted p. 2");
  await entry.locator('select[data-redact-field="basis"]').selectOption("Work product");
  await entry.locator('[data-redact-field="description"]').fill("Counsel's handwritten note");
  await page.locator(".app-dialog button", { hasText: /^Save$/ }).click();

  // The burned-in image: the middle of the box is black
  const center = await page.evaluate(async () => {
    const ex = CaseDocs.exhibits(caseData)[0];
    const b = ProductionExport.redactionsOf(ex.pages[1])[0];
    const img = await productionImage(ex.pages[1].imageBase64, { boxes: [b], label: ProductionExport.redactionLabel(ex) });
    const bitmap = await createImageBitmap(new Blob([img.jpeg], { type: "image/jpeg" }));
    const c = document.createElement("canvas"); c.width = bitmap.width; c.height = bitmap.height;
    const g = c.getContext("2d"); g.drawImage(bitmap, 0, 0);
    // A point inside the box but off the white label
    const px = g.getImageData(Math.round((b.x + b.w * 0.05) * c.width), Math.round((b.y + b.h * 0.1) * c.height), 1, 1).data;
    return [...px].slice(0, 3);
  });
  center.forEach(v => expect(v).toBeLessThan(40));

  // Produce originals: Exhibit 1 goes out as a redacted PDF instead of its original
  await page.evaluate(() => { exportEvidenceZip(); });
  await expect(page.locator(".production-withheld", { hasText: "Redacted" })).toHaveCount(1);
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".app-dialog button", { hasText: "Download zip" }).click()]);
  const zip = info.outputPath("redacted.zip");
  await download.saveAs(zip);
  const out = info.outputPath("redacted");
  execFileSync("unzip", ["-q", zip, "-d", out]);
  const files = fs.readdirSync(out).sort();
  expect(files).toEqual(["PLTF-000001-000002 Exhibit 1 - medical (redacted).pdf", "PLTF-000003 Exhibit 2 - notes.txt", "Privilege log.csv", "Production index.csv"]);
  const log = fs.readFileSync(path.join(out, "Privilege log.csv"), "utf8");
  expect(log).toContain("Counsel's handwritten note,Work product,,Redacted (page 2 of PLTF-000001 - PLTF-000002)");
  expect(log).toMatch(/^1,PLTF-000002,/m);
  expect(fs.readFileSync(path.join(out, "Production index.csv"), "utf8")).toContain("redactions burned in (PLTF-000002)");
  await expect(page.locator(".toast, [role=status]").filter({ hasText: "produced as PDF with the redactions burned in" }).first()).toBeVisible();
});
