// Evidence → Produce evidence: a zip of the original files named by Bates range, or Bates-stamped PDFs, plus an index
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const { test, expect, openApp, fixture } = require("./helpers");

async function produce(page, info, name, format, pick) {
  await page.evaluate(() => { exportEvidenceZip(); });
  await expect(page.locator(".production-exhibits input[data-index]")).toHaveCount(2);
  if (format) await page.check(`input[name="productionFormat"][value="${format}"]`);
  if (pick) await pick();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator(".app-dialog button", { hasText: "Download zip" }).click()
  ]);
  const zip = info.outputPath(`${name}.zip`);
  await download.saveAs(zip);
  const out = info.outputPath(name);
  execFileSync("unzip", ["-q", zip, "-d", out]);
  const read = file => fs.readFileSync(path.join(out, file));
  const list = dir => fs.readdirSync(path.join(out, dir), { withFileTypes: true })
    .flatMap(d => (d.isDirectory() ? list(path.join(dir, d.name)) : [path.join(dir, d.name)]));
  return { files: list("").sort(), read };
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
  expect(originals.read(originals.files[2]).toString()).toMatch(/\nPLTF-000001,PLTF-000002,Exhibit 1,,,2,original,/);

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

  // Confidential under a protective order (#118): legend on the stamp, suffix on the names, column in the index
  const conf = await produce(page, info, "confidential", "pdf", async () => { await page.click(".production-confidentiality summary"); await page.locator('select[data-conf="0"]').selectOption("aeo"); });
  expect(conf.files[0]).toBe("PLTF-000001-000002 Exhibit 1 - medical - AEO.pdf");
  expect(conf.read(conf.files[0]).toString("latin1")).toContain("(CONFIDENTIAL - ATTORNEYS' EYES ONLY   PLTF-000002) Tj");
  expect(conf.read("Production index.csv").toString()).toMatch(/Exhibit 1,CONFIDENTIAL - ATTORNEYS' EYES ONLY,/);
  expect(await page.evaluate(() => ProductionExport.confidentialityOf(CaseDocs.exhibits(caseData)[0]))).toBe("aeo");
  await page.evaluate(() => ProductionExport.setConfidentiality(CaseDocs.exhibits(caseData)[0], ""));

  // An exhibit with no stored original falls back to a stamped PDF of its pages
  await page.evaluate(() => { CaseDocs.exhibits(caseData)[1].pages.forEach(p => { delete p.original; }); });
  const fallback = await produce(page, info, "fallback");
  expect(fallback.files).toEqual(["PLTF-000001-000002 Exhibit 1 - medical.pdf", "PLTF-000003 Exhibit 2 - notes.pdf", "Production index.csv"]);
  expect(fallback.read(fallback.files[1]).toString("latin1")).toContain("(PLTF-000003) Tj");
  await expect(page.locator("body")).toContainText("No stored original for Exhibit 2");
});

test("produces for their requests for production, a folder per request", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    caseData.batesConfig = { prefix: "PLTF-", startNumber: 1, digits: 6 };
    const their = text => ({ id: newDiscoveryId(), text, response: "", servedBy: "DEFENDANT", status: "Pending" });
    caseData.documentRequests = [their("Produce all medical records."), their("Produce all notes about the accident."), their("Produce your tax returns.")];
  });

  await page.evaluate(() => { exportEvidenceZip(); });
  await expect(page.locator("#productionTag")).toHaveValue("rfp");
  await expect(page.locator(".production-request")).toHaveCount(3);
  const request = n => page.locator(".production-request").nth(n);
  await request(0).locator("summary").click();
  await request(0).locator('input[data-index="0"]').check();
  await request(0).locator('input[data-index="1"]').check();
  await expect(request(0).locator(".production-count")).toHaveText("2 documents");
  await request(1).locator("summary").click();
  await request(1).locator('input[data-index="1"]').check();
  await page.check("#productionFill");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator(".app-dialog button", { hasText: "Download zip" }).click()
  ]);
  const zip = info.outputPath("rfp.zip");
  await download.saveAs(zip);
  const out = info.outputPath("rfp");
  execFileSync("unzip", ["-q", zip, "-d", out]);
  const listing = execFileSync("unzip", ["-Z1", zip]).toString().trim().split("\n").sort();
  // Each document once, named by its Bates range; the responses cite it for every request it answers
  expect(listing).toEqual([
    "PLTF-000001-000002 Exhibit 1 - medical.pdf",
    "PLTF-000003 Exhibit 2 - notes.txt",
    "Production index.csv",
    "Responses by request.csv"
  ]);
  const byRequest = fs.readFileSync(path.join(out, "Responses by request.csv"), "utf8");
  expect(byRequest).toContain("Request,Text,Files in this production,Documents produced,Bates ranges");
  expect(byRequest).toContain("RFP 2,Produce all notes about the accident.,PLTF-000003 Exhibit 2 - notes.txt,Exhibit 2,PLTF-000003 (Exhibit 2)");
  expect(byRequest).toContain("RFP 3,Produce your tax returns.,,None,");
  expect(fs.readFileSync(path.join(out, "Production index.csv"), "utf8")).toContain(",Exhibit 2,,RFP 1; RFP 2,");
  // Then it offers to draft the written responses to serve with the production
  await expect(page.locator(".app-dialog", { hasText: "Serve the written responses" })).toBeVisible();
  await page.locator(".app-dialog button", { hasText: "Not now" }).click();

  // The links and the responses are saved with the case; a request with nothing produced keeps its empty response
  const saved = await page.evaluate(() => caseData.documentRequests.map(r => [(r.producedExhibits || []).length, r.response]));
  expect(saved).toEqual([
    [2, "Responsive documents are produced as PLTF-000001 through PLTF-000002 (Exhibit 1) and PLTF-000003 (Exhibit 2)."],
    [1, "Responsive documents are produced as PLTF-000003 (Exhibit 2)."],
    [0, ""]
  ]);

  // Everything in one output: the RFP production plus the evidence not linked to a request
  await page.setInputFiles("#fileInput", [{ name: "receipt.txt", mimeType: "text/plain", buffer: Buffer.from("Receipt for the tow truck, $180, paid March 3, 2026.") }]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 3, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => { exportEvidenceZip(); });
  await page.uncheck("#productionSupplemental");
  await page.check("#productionUnlinked");
  const [all] = await Promise.all([page.waitForEvent("download"), page.locator(".app-dialog button", { hasText: "Download zip" }).click()]);
  const zipAll = info.outputPath("rfp-all.zip");
  await all.saveAs(zipAll);
  await page.locator(".app-dialog button", { hasText: "Not now" }).click();
  const allListing = execFileSync("unzip", ["-Z1", zipAll]).toString().trim().split("\n").sort();
  expect(allListing.filter(f => !f.endsWith(".csv"))).toEqual(["PLTF-000001-000002 Exhibit 1 - medical.pdf", "PLTF-000003 Exhibit 2 - notes.txt", "PLTF-000004 Exhibit 3 - receipt.txt"]);
  const allIndex = execFileSync("unzip", ["-p", zipAll, "Production index.csv"]).toString();
  expect(allIndex).toMatch(/,Exhibit 3,,None \(produced in addition\),/);
  expect(execFileSync("unzip", ["-p", zipAll, "Responses by request.csv"]).toString()).not.toContain("Exhibit 3");
  await expect(page.locator("body")).toContainText("Also produced 1 exhibit not linked to any request (Exhibit 3)");

  // Next time the dialog opens with those exhibits still ticked; folders per request only when asked for
  await page.evaluate(() => { exportEvidenceZip(); });
  await expect(page.locator(".production-request").nth(0).locator(".production-count")).toHaveText("2 documents");
  await page.check("#productionFolders");
  await page.uncheck("#productionSupplemental");
  const [again] = await Promise.all([page.waitForEvent("download"), page.locator(".app-dialog button", { hasText: "Download zip" }).click()]);
  const zip2 = info.outputPath("rfp-folders.zip");
  await again.saveAs(zip2);
  expect(execFileSync("unzip", ["-Z1", zip2]).toString().trim().split("\n").sort()).toEqual([
    "Production index.csv",
    "RFP 1 - Medical records/PLTF-000001-000002 Exhibit 1 - medical.pdf",
    "RFP 1 - Medical records/PLTF-000003 Exhibit 2 - notes.txt",
    "RFP 2 - Notes about the accident/PLTF-000003 Exhibit 2 - notes.txt",
    "Responses by request.csv"
  ]);
});

test("a withheld exhibit becomes a slip sheet, and the zip has the privilege log", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => { caseData.batesConfig = { prefix: "PLTF-", startNumber: 1, digits: 6 }; });

  // Mark Exhibit 2 withheld in the Privilege log dialog
  await page.evaluate(() => { openPrivilegeLog(); });
  const entry = page.locator(".privilege-entry").nth(1);
  await entry.locator("input[data-withhold]").check();
  await entry.locator('select[data-field="basis"]').selectOption("Work product");
  await entry.locator('[data-field="author"]').fill("Plaintiff");
  await entry.locator('[data-field="description"]').fill("Notes prepared at counsel's request");
  await page.locator(".app-dialog button", { hasText: /^Save$/ }).click();
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[1].privilege.basis)).toBe("Work product");

  const zipped = await produce(page, info, "privilege");
  expect(zipped.files).toEqual(["PLTF-000001-000002 Exhibit 1 - medical.pdf", "PLTF-000003 Exhibit 2 - notes (withheld).pdf", "Privilege log.csv", "Production index.csv"]);
  const slip = zipped.read(zipped.files[1]).toString("latin1");
  expect(slip).toContain("(DOCUMENT WITHHELD) Tj");
  expect(slip).toContain("(PLTF-000003) Tj");
  expect(slip).not.toContain("forklift"); // nothing of the withheld text
  expect(zipped.read("Privilege log.csv").toString()).toContain("1,PLTF-000003,,Text file,Plaintiff,,Notes prepared at counsel's request,Work product,");
  await expect(page.locator(".production-withheld")).toHaveCount(0); // dialog closed
});

test("stamps the Bates numbers onto original PDFs, keeping their text, and leaves other originals as they are", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => { caseData.batesConfig = { prefix: "PLTF-", startNumber: 1, digits: 6 }; ProductionExport.setConfidentiality(CaseDocs.exhibits(caseData)[0], "confidential"); });

  const stamped = await produce(page, info, "stamped", "stamped");
  expect(stamped.files).toEqual(["PLTF-000001-000002 Exhibit 1 - medical - CONFIDENTIAL.pdf", "PLTF-000003 Exhibit 2 - notes.txt", "Production index.csv"]);
  expect(stamped.read(stamped.files[1]).equals(fs.readFileSync(fixture("notes.txt")))).toBe(true);
  const original = await page.evaluate(async b64 => {
    const pdf = await pdfjsLib.getDocument({ data: Uint8Array.from(atob(b64), c => c.charCodeAt(0)) }).promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) pages.push((await (await pdf.getPage(i)).getTextContent()).items.map(t => t.str).join(" "));
    return pages;
  }, fs.readFileSync(fixture("medical.pdf")).toString("base64"));
  const text = await page.evaluate(async b64 => {
    const pdf = await pdfjsLib.getDocument({ data: Uint8Array.from(atob(b64), c => c.charCodeAt(0)) }).promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) pages.push((await (await pdf.getPage(i)).getTextContent()).items.map(t => t.str).join(" "));
    return pages;
  }, stamped.read(stamped.files[0]).toString("base64"));
  expect(text.length).toBe(2);
  text.forEach((t, i) => {
    expect(t).toContain(original[i].trim());
    expect(t).toContain(`CONFIDENTIAL   PLTF-00000${i + 1}`);
  });
  expect(stamped.read("Production index.csv").toString()).toMatch(/,original\, Bates numbers stamped on its PDF pages \(SHA-256 is of the original before stamping\),|"original, Bates numbers stamped/);
});

test("productions are recorded; a supplemental one holds only what's new for each request, and changes are flagged", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    caseData.batesConfig = { prefix: "PLTF-", startNumber: 1, digits: 6 };
    const their = text => ({ id: newDiscoveryId(), text, response: "", servedBy: "DEFENDANT", status: "Pending" });
    caseData.documentRequests = [their("Produce all medical records."), their("Produce all notes about the accident.")];
    const [a] = CaseDocs.exhibits(caseData).map(ex => ProductionExport.keyOf(ex));
    ProductionExport.setResponsive(caseData, 0, [a]);
  });
  const files = {};
  const download = async name => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.locator(".app-dialog button", { hasText: "Download zip" }).click()]);
    const zip = info.outputPath(`${name}.zip`);
    await dl.saveAs(zip);
    await page.locator(".app-dialog button", { hasText: "Not now" }).click();
    files[name] = execFileSync("unzip", ["-p", zip, "Responses by request.csv"]).toString();
    return execFileSync("unzip", ["-Z1", zip]).toString().trim().split("\n").filter(f => !f.endsWith(".csv")).sort();
  };

  // Production 1: Exhibit 1 for RFP 1. No history yet, so no Supplemental box
  await page.evaluate(() => { exportEvidenceZip(); });
  await expect(page.locator("#productionSupplemental")).toHaveCount(0);
  expect(await download("p1")).toEqual(["PLTF-000001-000002 Exhibit 1 - medical.pdf"]);
  await expect(page.locator("body")).toContainText("Recorded as Production 1.");
  expect(await page.evaluate(() => ProductionHistory.list(caseData).map(ProductionHistory.describe))).toEqual([expect.stringMatching(/^Production 1 · \d{4}-\d\d-\d\d · originals · PLTF-000001 – PLTF-000002 · 1 exhibit · RFP 1$/)]);

  // Later, Exhibit 2 also answers RFP 1 and Exhibit 1 answers RFP 2: the supplemental production holds only those
  await page.evaluate(() => {
    const [a, b] = CaseDocs.exhibits(caseData).map(ex => ProductionExport.keyOf(ex));
    ProductionExport.setResponsive(caseData, 0, [a, b]);
    ProductionExport.setResponsive(caseData, 1, [a]);
  });
  await page.evaluate(() => { exportEvidenceZip(); });
  await expect(page.locator(".production-history summary")).toHaveText("Past productions (1)");
  await expect(page.locator("#productionSupplemental")).toBeChecked();
  // Exhibit 1 was served already: it isn't produced again, but RFP 2's response cites its Bates numbers
  expect(await download("p2")).toEqual(["PLTF-000003 Exhibit 2 - notes.txt"]);
  expect(files.p2).toContain("RFP 2,Produce all notes about the accident.,produced before,Exhibit 1,PLTF-000001 through PLTF-000002 (Exhibit 1)");
  await expect(page.locator("body")).toContainText("Recorded as Production 2.");

  // Exhibit 1 loses a page: the dialog flags it, and a past index can be downloaded again
  await page.evaluate(() => { CaseDocs.exhibits(caseData)[0].pages.pop(); exportEvidenceZip(); });
  await expect(page.locator(".production-changed")).toContainText("Exhibit 1 (Production 1: 2 pages then, 1 now; Bates PLTF-000001 – PLTF-000002 then, PLTF-000001 now)");
  await page.locator(".production-history summary").click();
  const [index] = await Promise.all([page.waitForEvent("download"), page.locator('[data-history-index="1"]').click()]);
  expect(index.suggestedFilename()).toBe("Production 1 index.csv");
  expect(fs.readFileSync(await index.path(), "utf8")).toContain("PLTF-000001,PLTF-000002,Exhibit 1");
});

test("a request can be answered by some pages of an exhibit: suggested or typed, produced as a stamped PDF of those pages", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    caseData.batesConfig = { prefix: "PLTF-", startNumber: 1, digits: 6 };
    const their = text => ({ id: newDiscoveryId(), text, response: "", servedBy: "DEFENDANT", status: "Pending" });
    caseData.documentRequests = [their("Produce all medical records."), their("Produce the doctor's notes.")];
    // The agent suggests only page 2 of Exhibit 1 for RFP 1
    const key = ProductionExport.keyOf(CaseDocs.exhibits(caseData)[0]);
    ProductionExport.suggestExhibits(caseData, 1, [{ key, reason: "The report on page 2", pages: [2] }]);
  });

  await page.evaluate(() => { exportEvidenceZip(); });
  const request = n => page.locator(".production-request").nth(n);
  await request(0).locator("summary").click();
  const suggested = request(0).locator(".production-row.is-suggested");
  await expect(suggested.locator("[data-pages]")).toHaveValue("2");
  await suggested.locator("input[type=checkbox]").check();
  // For RFP 2 the user types the page
  await request(1).locator("summary").click();
  const row = request(1).locator(".production-row", { has: page.locator('input[data-index="0"]') });
  await row.locator("input[type=checkbox]").check();
  await row.locator("[data-pages]").fill("2");
  await page.check("#productionFill");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator(".app-dialog button", { hasText: "Download zip" }).click()
  ]);
  const zip = info.outputPath("pages.zip");
  await download.saveAs(zip);
  const listing = execFileSync("unzip", ["-Z1", zip]).toString().trim().split("\n").sort();
  // Both requests want page 2: it is produced once
  expect(listing).toEqual([
    "PLTF-000002 Exhibit 1 Pg 2 - medical.pdf",
    "Production index.csv",
    "Responses by request.csv"
  ]);
  const out = info.outputPath("pages");
  execFileSync("unzip", ["-q", zip, "-d", out]);
  const pdf = fs.readFileSync(path.join(out, "PLTF-000002 Exhibit 1 Pg 2 - medical.pdf"), "latin1");
  expect((pdf.match(/\/Type\s*\/Page\b/g) || []).length).toBe(1);
  expect(pdf).toContain("PLTF-000002");
  expect(pdf).not.toContain("PLTF-000001");
  const saved = await page.evaluate(() => caseData.documentRequests.map(r => [Object.values(r.producedPages || {}), r.response]));
  expect(saved).toEqual([
    [[[2]], "Responsive documents are produced as PLTF-000002 (Exhibit 1, Pg 2)."],
    [[[2]], "Responsive documents are produced as PLTF-000002 (Exhibit 1, Pg 2)."]
  ]);
});
