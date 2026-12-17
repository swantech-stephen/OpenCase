// Poorly read pages (issue #616): scanned pages whose text came out garbled, found by scoring the text (how many
// tokens look like words, how many common words there are, odd characters, very little text for a full page), and
// re-read from the page image by a model that can see images. The new text waits beside the old as a suggestion
// until the person (or the agent, told to) accepts it; the first text is kept so the change can be undone. The
// page's image and its source hash are never touched. Pure logic shared by the browser and the tests; the screen
// is open-ocr-quality.js.
//
//   page.rereadSuggestion = { text, at, model }      the model's reading, until accepted or dismissed
//   page.ocrOriginal = { rawText, textSource, ocr }   the text before the first accepted re-read
//   page.reread = { at, model }                       when the page's text came from a re-read
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OcrQuality = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const str = v => (v == null ? "" : String(v));
  const POOR = 60;

  const COMMON = new Set(("the of and to a in is that for it as was with be by on not he she i this are or his her at from " +
    "have an they which one you were all we their there been has would when who will more no if out so said what up its about " +
    "into than them can only other new some could time these two may then do first any my now such like our over man me even " +
    "most made after also did many before must through back years where much your way well down should because each just those " +
    "people how too little state good very make world still own see men work long get here between both life being under never " +
    "day same another know while last might us great old year off come since against go came right used take three " +
    "plaintiff defendant court case county state party parties motion order filed date dated page exhibit document documents " +
    "request requests response respond answer complaint discovery admit admitted deny denied paragraph section law attorney " +
    "counsel judge hearing trial evidence witness notice service served pursuant rule rules shall agreement lease contract " +
    "payment paid amount dollars property information records copy copies signed signature mr mrs ms dr inc llc company " +
    "dear sincerely regarding re please thank email sent received subject january february march april june july august " +
    "september october november december monday tuesday wednesday thursday friday street suite city phone").split(/\s+/));

  const textOf = p => str(p && (p.rawText || p.textExtract || p.extractedText)).trim();
  const hasImage = p => /^data:image\//.test(str(p && p.imageBase64));

  /**
   * How readable a page's text is, 0–100, with the reasons it lost points: { score, reasons, words }.
   * A page with no image is never scored down for being short (it may simply be a short page of real text).
   */
  function score(text, { image = false } = {}) {
    const t = str(text);
    const tokens = t.split(/\s+/).filter(Boolean);
    const reasons = [];
    if (!tokens.length) return { score: image ? 0 : 100, reasons: image ? ["No text on a scanned page."] : [], words: 0 };
    const words = tokens.map(w => w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "")).filter(Boolean);
    const wordlike = words.filter(w => /^\d[\d,.\-/:]*$/.test(w) || (/^[A-Za-z][A-Za-z'’\-]*$/.test(w) && (/[aeiouy]/i.test(w) || w.length <= 3) && !/[a-z][A-Z]{2,}/.test(w) && !/(.)\1\1/.test(w)));
    const common = words.filter(w => COMMON.has(w.toLowerCase()));
    const odd = (t.match(/[^\w\s.,;:'"’“”()\-–—/$%&§?!@#*\[\]]/g) || []).length;
    const shape = words.length ? wordlike.length / words.length : 0;
    const commonRate = words.length ? common.length / words.length : 0;
    const oddRate = odd / Math.max(1, t.replace(/\s/g, "").length);
    let s = 100;
    if (shape < 0.85) { s -= Math.round((0.85 - shape) * 160); reasons.push(`Only ${Math.round(shape * 100)}% of the words look like words.`); }
    if (words.length >= 25 && commonRate < 0.12) { s -= Math.round((0.12 - commonRate) * 300); reasons.push("Very few ordinary words (the, of, and…)."); }
    if (oddRate > 0.02) { s -= Math.min(40, Math.round(oddRate * 600)); reasons.push(`Many odd characters (${Math.round(oddRate * 100)}%).`); }
    if (image && t.length < 200) { s -= 30; reasons.push("Very little text for a scanned page."); }
    return { score: Math.max(0, Math.min(100, s)), reasons, words: words.length };
  }

  /** A page's score, counting the OCR's own low confidence too */
  function pageScore(p) {
    const r = score(textOf(p), { image: hasImage(p) });
    if (p && p.ocr && Number(p.ocr.confidence) < 60 && !p.reread) {
      const conf = Number(p.ocr.confidence);
      r.score = Math.min(r.score, conf);
      r.reasons.push(`OCR was ${conf}% sure of it.`);
    }
    return r;
  }

  const labelOf = doc => str(doc && (doc.id || doc.label || doc.name || "Document"));

  /** The pages worth re-reading: images whose text scores under the bar, worst first: [{ doc, label, page, score, reasons, text, suggestion }] */
  /** A page cut from a PDF ("name (Pg 3)"), as opposed to a photo or a screenshot */
  const isScan = p => p.originalPage != null || /\(Pg \d+\)\s*$/.test(str(p.sourceFile));

  function poorPages(caseData, { below = POOR, doc: only = null } = {}) {
    const out = [];
    docs().all(caseData).forEach(doc => {
      if (only && doc !== only) return;
      (doc.pages || []).forEach((p, i) => {
        if (!hasImage(p)) return;
        // A photo has no text to get wrong: only pages scanned from a PDF are read with OCR in the first place
        if (!textOf(p) && !isScan(p)) return;
        const r = pageScore(p);
        if (r.score >= below && !p.rereadSuggestion) return;
        out.push({ doc, label: labelOf(doc), page: i + 1, score: r.score, reasons: r.reasons, text: textOf(p), suggestion: p.rereadSuggestion || null });
      });
    });
    return out.sort((a, b) => a.score - b.score || a.label.localeCompare(b.label) || a.page - b.page);
  }

  /** Pages already replaced with a re-read, so the change can be undone */
  function rereadPages(caseData) {
    const out = [];
    docs().all(caseData).forEach(doc => (doc.pages || []).forEach((p, i) => {
      if (p.reread && p.ocrOriginal) out.push({ doc, label: labelOf(doc), page: i + 1, text: textOf(p), before: str(p.ocrOriginal.rawText), model: str(p.reread.model) });
    }));
    return out;
  }

  const SCHEMA = { type: "object", additionalProperties: false, required: ["text"], properties: { text: { type: "string", description: "Every word on the page, exactly as written, in reading order." } } };

  /** The request for one page: its image, and the old text as a hint for layout only */
  function buildMessages(page) {
    const old = textOf(page);
    return [{
      role: "user",
      content: [
        { type: "text", text: `Copy all of the text on this scanned page exactly as written, in reading order, keeping line breaks and numbering. Do not summarize, correct or add anything. Write [illegible] for words you can't read.${old ? `\n\nA machine already tried and got this (often wrong; use only the image):\n"""\n${old.slice(0, 1500)}\n"""` : ""}` },
        { type: "image_url", image_url: { url: page.imageBase64 } }
      ]
    }];
  }

  /** Keeps a model's reading beside the page's text: the suggestion, or null when it isn't any better */
  function suggest(page, text, { model = "", at = new Date().toISOString() } = {}) {
    const t = str(text).replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
    if (!t) return null;
    const before = pageScore(page).score;
    const after = score(t, { image: true }).score;
    page.rereadSuggestion = { text: t, at, model: str(model), before, after };
    return page.rereadSuggestion;
  }

  /** Puts the suggested reading in as the page's text, keeping the first text for undo: true when applied */
  function accept(page) {
    const s = page && page.rereadSuggestion;
    if (!s) return false;
    if (!page.ocrOriginal) page.ocrOriginal = { rawText: str(page.rawText), textSource: str(page.textSource), ocr: page.ocr || null };
    page.rawText = s.text;
    page.textSource = "reread";
    page.reread = { at: s.at, model: s.model };
    delete page.rereadSuggestion;
    return true;
  }

  function dismiss(page) {
    if (!page || !page.rereadSuggestion) return false;
    delete page.rereadSuggestion;
    return true;
  }

  /** Puts the first text back: true when undone */
  function undo(page) {
    const o = page && page.ocrOriginal;
    if (!o) return false;
    page.rawText = o.rawText;
    if (o.textSource) page.textSource = o.textSource; else delete page.textSource;
    if (o.ocr) page.ocr = o.ocr;
    delete page.ocrOriginal;
    delete page.reread;
    return true;
  }

  return { POOR, COMMON, score, pageScore, poorPages, rereadPages, SCHEMA, buildMessages, suggest, accept, dismiss, undo };
});
