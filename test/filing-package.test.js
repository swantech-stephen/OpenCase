// Filing package (issue #219): checks, cited exhibits, size splitting, PDF/A pieces and the assembled PDF
const test = require("node:test");
const assert = require("node:assert");
const { PDFDocument, PDFName, StandardFonts } = require("pdf-lib");
const FilingPackage = require("../modules/filing-package");
const FilingPdf = require("../modules/filing-pdf");

test("checks, cited exhibits and parts", () => {
  const caseData = { caseInfo: { caseNumber: "24-CV-100" } };
  const text = "IN THE SUPERIOR COURT\nCivil Action No. 24-CV-100\nMOTION TO COMPEL\nSee Exhibit 1 and Ex. 3.\nRespectfully submitted,\n/s/ Jane Doe";
  const byId = Object.fromEntries(FilingPackage.checks(text, { caseData, title: "Motion to compel" }).map(c => [c.id, c.ok]));
  assert.deepStrictEqual(byId, { caption: true, signature: true, service: false, "proposed-order": false });
  assert.deepStrictEqual(FilingPackage.citedExhibits(text, ["Exhibit 1", "Exhibit 2", "Exhibit 3", "Exhibit 10"]), ["Exhibit 1", "Exhibit 3"]);
  assert.deepStrictEqual(FilingPackage.planParts([3, 4, 4, 9, 1], 10), [[0, 1], [2], [3, 4]]);
  assert.strictEqual(FilingPackage.profileOf({ filingProfile: { maxMB: 25 } }).maxMB, 25);
  assert.match(FilingPackage.manualChecks(caseData, { nextDeadline: { date: "2027-01-08", title: "Response due" } })[1], /2027-01-08/);
  const icc = FilingPackage.iccSrgb();
  assert.strictEqual(icc.length, (icc[0] << 24 | icc[1] << 16 | icc[2] << 8 | icc[3]));
  assert.strictEqual(String.fromCharCode(...icc.slice(36, 40)), "acsp");
  assert.match(FilingPackage.xmp({ title: "T" }), /pdfaid:part>2</);
});

async function onePagePdf(label, pad = 0) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  page.drawText(label, { x: 72, y: 700, size: 12, font: await doc.embedFont(StandardFonts.Helvetica) });
  if (pad) doc.attach(new Uint8Array(pad).map((_, i) => (i * 7919) % 251), "pad.bin", { mimeType: "application/octet-stream" });
  return doc.save();
}

function bookmarks(doc) {
  const titles = [];
  const outlines = doc.catalog.lookup(PDFName.of("Outlines"));
  let item = outlines && outlines.lookup(PDFName.of("First"));
  while (item) { titles.push(item.lookup(PDFName.of("Title")).decodeText()); item = item.lookup(PDFName.of("Next")); }
  return titles;
}

test("builds one bookmarked PDF/A, and splits under a size limit", async () => {
  const mainPdf = await onePagePdf("Motion");
  const exhibits = [
    { label: "Exhibit 1", title: "Lease", kind: "pdf", bytes: await onePagePdf("Lease", 40000) },
    { label: "Exhibit 2", title: "", kind: "pdf", bytes: await onePagePdf("Photo", 40000) }
  ];
  const covers = [await onePagePdf("EXHIBIT 1"), await onePagePdf("EXHIBIT 2")];
  const [whole] = await FilingPdf.build({ mainPdf, covers, exhibits, title: "Motion" }, 0);
  const doc = await PDFDocument.load(whole.bytes);
  assert.strictEqual(doc.getPageCount(), 5);
  assert.deepStrictEqual(bookmarks(doc), ["Motion", "Exhibit 1: Lease", "Exhibit 2"]);
  assert.ok(doc.catalog.get(PDFName.of("Metadata")) && doc.catalog.get(PDFName.of("OutputIntents")), "PDF/A metadata and output intent");

  const parts = await FilingPdf.build({ mainPdf, covers, exhibits, title: "Motion" }, whole.bytes.length - 1000);
  assert.ok(parts.length >= 2, "split into parts");
  assert.deepStrictEqual(parts.flatMap(p => p.exhibits), ["Exhibit 1", "Exhibit 2"]);
  assert.strictEqual(parts.reduce((n, p) => n + p.pages, 0), 5);
  const first = await PDFDocument.load(parts[0].bytes);
  assert.strictEqual(bookmarks(first)[0], "Motion");
});
