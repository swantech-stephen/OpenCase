// OCR for scanned pages (issue #115): which pages need it, and storing what OCR read as the page's text, marked
// as OCR. Pure logic shared by the browser and the tests; the browser side (tesseract.js) is in ocr.js.
//
//   page.rawText = text read by OCR, page.ocr = { confidence: 0–100, words, at }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OcrPages = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const str = v => (v == null ? "" : String(v));
  /** Below this, OCR is a guess: the AI still gets the page image, and the text is marked unreliable */
  const LOW_CONFIDENCE = 60;
  const MIN_TEXT = 20;

  const textOf = p => str(p && (p.rawText || p.textExtract || p.extractedText)).trim();
  const hasImage = p => /^data:image\//.test(str(p && p.imageBase64));
  /** A page with an image and (almost) no text that OCR hasn't tried yet */
  const needsOcr = p => hasImage(p) && textOf(p).length < MIN_TEXT && !(p && p.ocr);

  const allDocs = caseData => [...docs().all(caseData), ...(Array.isArray(caseData && caseData.clerkDocs) ? caseData.clerkDocs : [])];
  const labelOf = doc => str(doc && (doc.id || doc.label || doc.sourceFile || "Document"));

  /** [{ doc, label, pages: [index] }] for the documents with pages to read */
  function pending(caseData, onlyDoc) {
    return allDocs(caseData)
      .filter(doc => !onlyDoc || doc === onlyDoc)
      .map(doc => ({ doc, label: labelOf(doc), pages: (doc.pages || []).map((p, i) => (needsOcr(p) ? i : -1)).filter(i => i >= 0) }))
      .filter(x => x.pages.length);
  }

  /** Tidies OCR output: no trailing spaces, at most one blank line in a row, no stray "|" column rules */
  function clean(text) {
    return str(text).replace(/\r/g, "").split("\n").map(l => l.replace(/\s+$/, "").replace(/^\|\s*/, "")).join("\n")
      .replace(/\n{3,}/g, "\n\n").trim();
  }

  /** Stores what OCR read on a page. A page that had some text keeps it unless OCR found clearly more. */
  function apply(page, text, confidence, at = new Date().toISOString()) {
    const read = clean(text);
    const conf = Math.max(0, Math.min(100, Math.round(Number(confidence) || 0)));
    page.ocr = { confidence: conf, words: read ? read.split(/\s+/).length : 0, at };
    if (read.length > textOf(page).length) page.rawText = read;
    return page.ocr;
  }

  const isOcr = p => !!(p && p.ocr && p.ocr.words);
  const unreliable = p => isOcr(p) && p.ocr.confidence < LOW_CONFIDENCE;
  /** The note a reader of the text gets for an OCR page */
  const note = p => (!isOcr(p) ? "" : unreliable(p)
    ? `(read by OCR, low confidence ${p.ocr.confidence}%: words may be wrong; check the page image)`
    : `(read by OCR, ${p.ocr.confidence}% confidence)`);

  /** How many pages of the case were read by OCR, and how many still could be */
  function summary(caseData) {
    let read = 0, low = 0;
    allDocs(caseData).forEach(doc => (doc.pages || []).forEach(p => { if (isOcr(p)) { read += 1; if (unreliable(p)) low += 1; } }));
    return { read, low, pending: pending(caseData).reduce((n, x) => n + x.pages.length, 0) };
  }

  return { LOW_CONFIDENCE, needsOcr, pending, clean, apply, isOcr, unreliable, note, summary };
});
