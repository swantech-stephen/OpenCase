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

// A 1x1 white PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC", "base64");

function pageStreams(doc, i) {
  const zlib = require("zlib");
  const { PDFArray, PDFRawStream } = require("pdf-lib");
  const contents = doc.getPage(i).node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map(r => doc.context.lookup(r)) : [contents];
  return streams.filter(s => s instanceof PDFRawStream).map(s => {
    const raw = Buffer.from(s.getContents());
    try { return zlib.inflateSync(raw).toString("latin1"); } catch { return raw.toString("latin1"); }
  }).join("\n");
}

test("the hidden text on a scanned page keeps curly quotes, dashes and accents searchable", () => {
  assert.strictEqual(FilingPdf.searchableLine("I don’t recall “the lease” — José, café…"), "I don't recall \"the lease\" - Jose, cafe...");
  assert.strictEqual(FilingPdf.searchableLine("中 text"), "  text".replace(/^ /, " "));
});

test("pictures and page images become pages, with a bookmark on their first page when there's no cover", async () => {
  const mainPdf = await onePagePdf("Motion");
  const exhibits = [
    { label: "Exhibit A", title: "Photo", kind: "image", type: "image/png", bytes: PNG, text: "" },
    { label: "Exhibit B", title: "Texts", kind: "pages", pages: [
      { type: "image/png", bytes: PNG, text: "He said “I don’t care”" },
      { type: "image/png", bytes: PNG, text: "" }
    ] }
  ];
  const [whole] = await FilingPdf.build({ mainPdf, covers: [], exhibits, title: "Motion", pdfa: false }, 0);
  const doc = await PDFDocument.load(whole.bytes);
  assert.strictEqual(doc.getPageCount(), 4);
  assert.deepStrictEqual(bookmarks(doc), ["Motion", "Exhibit A: Photo", "Exhibit B: Texts"]);
  assert.ok(pageStreams(doc, 2).includes(Buffer.from("He said \"I don't care\"").toString("hex").toUpperCase()), "the OCR text is laid over the page image");
  assert.ok(!doc.catalog.get(PDFName.of("Metadata")), "PDF/A metadata only when asked");
});

test("page numbers are laid over every page", async () => {
  const seen = [];
  const renderNumbers = async n => { seen.push(n); const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica); for (let i = 0; i < n; i++) d.addPage([612, 792]).drawText(`Page ${i + 1} of ${n}`, { x: 280, y: 20, size: 10, font: f }); return d.save(); };
  const [whole] = await FilingPdf.build({ mainPdf: await onePagePdf("Motion"), exhibits: [{ label: "Exhibit 1", kind: "pdf", bytes: await onePagePdf("Lease") }], covers: [], title: "Motion", renderNumbers }, 0);
  assert.deepStrictEqual(seen, [2]);
  const doc = await PDFDocument.load(whole.bytes);
  for (let i = 0; i < 2; i++) assert.match(pageStreams(doc, i), /Do/, `page ${i + 1} draws the number overlay`);
});

test("checks: working notes left in, and record cites not checked or with problems", () => {
  const FP = require("../modules/filing-package");
  const text = "Civil Action No. 1\nThe roof leaked (Exhibit 1, Pg 1).\nLeft out (2), delete this note before filing:\nRespectfully submitted\nCertificate of Service";
  const by = (list, id) => list.find(c => c.id === id);
  const caseData = { caseInfo: { caseNumber: "1" } };
  let list = FP.checks(text, { caseData, title: "Brief" });
  assert.equal(by(list, "notes").ok, false);
  assert.match(by(list, "record-cites").detail, /Run Check record cites/);
  list = FP.checks(text, { caseData, title: "Brief", draft: { recordCiteCheck: { problems: 1 } } });
  assert.match(by(list, "record-cites").detail, /found 1 cite the page doesn't support/);
  list = FP.checks("No cites here. Respectfully submitted", { caseData, draft: { recordCiteCheck: { problems: 0 } } });
  assert.equal(by(list, "record-cites"), undefined);
  assert.equal(by(list, "notes"), undefined);
  assert.equal(by(FP.checks(text, { caseData, draft: { recordCiteCheck: { problems: 0 } } }), "record-cites").ok, true);
});
