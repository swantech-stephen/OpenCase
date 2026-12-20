// Server-only (plain CommonJS, not imported in modules/index.js): builds a filing package PDF (issue #219) from the
// document rendered by Chromium, a cover sheet for each exhibit, and the exhibits' own pages. Adds a bookmark for
// each exhibit (after the document's own headings), page numbers, a searchable text layer on scanned pages, and
// PDF/A-2b metadata, then splits it into parts under the court's size limit.
const { PDFDocument, PDFName, PDFDict, PDFNumber, PDFHexString, StandardFonts, TextRenderingMode,
  beginText, endText, setFontAndSize, setTextRenderingMode, moveText, showText, pushGraphicsState, popGraphicsState } = require("pdf-lib");
const FilingPackage = require("./filing-package");

const LETTER = [612, 792];

/** Appends an item to the document's top-level bookmarks */
function addBookmark(doc, title, pageRef) {
  const ctx = doc.context;
  let outlinesRef = doc.catalog.get(PDFName.of("Outlines"));
  let outlines = outlinesRef && ctx.lookup(outlinesRef, PDFDict);
  if (!outlines) {
    outlines = ctx.obj({ Type: "Outlines", Count: 0 });
    outlinesRef = ctx.register(outlines);
    doc.catalog.set(PDFName.of("Outlines"), outlinesRef);
  }
  const item = ctx.obj({ Title: PDFHexString.fromText(title), Parent: outlinesRef, Dest: [pageRef, "Fit"] });
  const ref = ctx.register(item);
  const lastRef = outlines.get(PDFName.of("Last"));
  if (lastRef) { ctx.lookup(lastRef, PDFDict).set(PDFName.of("Next"), ref); item.set(PDFName.of("Prev"), lastRef); }
  else outlines.set(PDFName.of("First"), ref);
  outlines.set(PDFName.of("Last"), ref);
  const count = outlines.get(PDFName.of("Count"));
  outlines.set(PDFName.of("Count"), PDFNumber.of(Math.abs(count ? count.asNumber() : 0) + 1));
  doc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));
}

/** A line the standard font can encode: curly quotes, dashes and accents become their plain forms so a search still finds them */
function searchableLine(line) {
  return String(line)
    .replace(/[\u2018\u2019\u201A\u2032]/g, "'").replace(/[\u201C\u201D\u201E\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\u2026/g, "...").replace(/[\u00A0\u2000-\u200A\u202F]/g, " ")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, " ");
}

/** Invisible text (rendering mode 3) over a scanned page, so it can be searched and copied */
function addTextLayer(doc, page, text, font) {
  const lines = String(text || "").split(/\r?\n/).map(searchableLine).filter(l => l.trim()).slice(0, 400);
  if (!lines.length) return;
  const { height } = page.getSize();
  const size = 9;
  const key = page.node.newFontDictionary("OCText", font.ref);
  const ops = [pushGraphicsState(), beginText(), setFontAndSize(key, size), setTextRenderingMode(TextRenderingMode.Invisible), moveText(36, height - 40)];
  lines.forEach((l, i) => { if (i) ops.push(moveText(0, -size * 1.15)); ops.push(showText(font.encodeText(l))); });
  ops.push(endText(), popGraphicsState());
  page.pushOperators(...ops);
}

/** Adds an exhibit's pages: its own PDF, an image, or the page images (with their text) the app keeps */
async function addExhibitPages(doc, ex, ocrFont) {
  if (ex.kind === "pdf") {
    const src = await PDFDocument.load(ex.bytes, { ignoreEncryption: false, updateMetadata: false });
    const pages = await doc.copyPages(src, src.getPageIndices());
    pages.forEach(p => doc.addPage(p));
    return pages.length;
  }
  const images = ex.kind === "image" ? [{ bytes: ex.bytes, type: ex.type, text: ex.text || "" }] : ex.pages || [];
  for (const img of images) {
    const embedded = /png/i.test(img.type) ? await doc.embedPng(img.bytes) : await doc.embedJpg(img.bytes);
    const [w, h] = LETTER;
    const scale = Math.min((w - 72) / embedded.width, (h - 72) / embedded.height, 1.5);
    const page = doc.addPage(LETTER);
    page.drawImage(embedded, { x: (w - embedded.width * scale) / 2, y: (h - embedded.height * scale) / 2, width: embedded.width * scale, height: embedded.height * scale });
    if (img.text) addTextLayer(doc, page, img.text, ocrFont);
  }
  return images.length;
}

function setPdfA(doc, { title, now }) {
  const ctx = doc.context;
  const xmp = ctx.stream(FilingPackage.xmp({ title, now }), { Type: "Metadata", Subtype: "XML" });
  doc.catalog.set(PDFName.of("Metadata"), ctx.register(xmp));
  const icc = ctx.flateStream(FilingPackage.iccSrgb(), { N: 3 });
  const intent = ctx.obj({ Type: "OutputIntent", S: "GTS_PDFA1", OutputConditionIdentifier: PDFHexString.fromText("sRGB"), Info: PDFHexString.fromText("sRGB IEC61966-2.1"), DestOutputProfile: ctx.register(icc) });
  doc.catalog.set(PDFName.of("OutputIntents"), ctx.obj([ctx.register(intent)]));
  const id = PDFHexString.of(require("crypto").randomBytes(16).toString("hex"));
  ctx.trailerInfo.ID = ctx.obj([id, id]);
  doc.setTitle(title, { showInWindowTitleBar: true });
  doc.setProducer("SuperSuit");
  doc.setCreator("SuperSuit");
  doc.setCreationDate(now);
  doc.setModificationDate(now);
}

/**
 * One PDF: the document, then each exhibit's cover sheet and pages. renderNumbers(n) returns a PDF of n pages that
 * hold only "Page i of n" (rendered by Chromium, so its font is embedded) to lay over each page.
 * opts: { mainPdf, covers: [pdfBytes], exhibits: [{ label, title, kind, bytes, type, pages }], title, pdfa, renderNumbers, now }
 */
async function buildOne({ mainPdf, covers = [], exhibits = [], title = "Filing", docTitle = null, pdfa = true, renderNumbers = null, now = new Date() }) {
  const doc = mainPdf ? await PDFDocument.load(mainPdf, { updateMetadata: false }) : await PDFDocument.create();
  const ocrFont = await doc.embedFont(StandardFonts.Helvetica); // only for invisible text, which PDF/A lets go unembedded
  if (mainPdf && !doc.catalog.get(PDFName.of("Outlines"))) addBookmark(doc, docTitle || title, doc.getPage(0).ref);
  for (let i = 0; i < exhibits.length; i++) {
    const ex = exhibits[i];
    if (covers[i]) {
      const coverDoc = await PDFDocument.load(covers[i]);
      const [cover] = await doc.copyPages(coverDoc, [0]);
      doc.addPage(cover);
      addBookmark(doc, `${ex.label}${ex.title ? `: ${ex.title}` : ""}`, cover.ref);
      await addExhibitPages(doc, ex, ocrFont);
    } else {
      const start = doc.getPageCount();
      await addExhibitPages(doc, ex, ocrFont);
      if (doc.getPageCount() > start) addBookmark(doc, `${ex.label}${ex.title ? `: ${ex.title}` : ""}`, doc.getPage(start).ref);
    }
  }
  const total = doc.getPageCount();
  if (renderNumbers && total) {
    const numbers = await PDFDocument.load(await renderNumbers(total));
    const embedded = await doc.embedPdf(numbers, numbers.getPageIndices());
    doc.getPages().forEach((page, i) => {
      const { width } = page.getSize();
      const e = embedded[i];
      if (e) page.drawPage(e, { x: (width - e.width) / 2, y: 0, width: e.width, height: e.height });
    });
  }
  if (pdfa) setPdfA(doc, { title, now });
  return { bytes: await doc.save({ useObjectStreams: false }), pages: total };
}

/**
 * The package, split under limitBytes at exhibit boundaries: [{ bytes, pages, exhibits: [labels] }]. Each part is
 * built on its own (own bookmarks and page numbers); the document is always in the first part.
 */
async function build(opts, limitBytes) {
  const whole = await buildOne(opts);
  if (!limitBytes || whole.bytes.length <= limitBytes || !opts.exhibits.length) return [{ ...whole, exhibits: opts.exhibits.map(e => e.label) }];
  const sizes = [(await buildOne({ ...opts, exhibits: [], covers: [] })).bytes.length];
  for (let i = 0; i < opts.exhibits.length; i++) sizes.push((await buildOne({ ...opts, mainPdf: null, exhibits: [opts.exhibits[i]], covers: [opts.covers[i]] })).bytes.length);
  const parts = FilingPackage.planParts(sizes, limitBytes);
  const out = [];
  for (const [n, idx] of parts.entries()) {
    const ex = idx.filter(i => i > 0).map(i => i - 1);
    const part = await buildOne({ ...opts, docTitle: opts.title, title: `${opts.title} (part ${n + 1} of ${parts.length})`, mainPdf: idx.includes(0) ? opts.mainPdf : null,
      exhibits: ex.map(i => opts.exhibits[i]), covers: ex.map(i => opts.covers[i]) });
    out.push({ ...part, exhibits: ex.map(i => opts.exhibits[i].label) });
  }
  return out;
}

module.exports = { build, buildOne, addBookmark, searchableLine };
