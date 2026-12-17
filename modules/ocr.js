// Function Module: OCR for scanned pages (issue #115). tesseract.js reads the page images in the browser, so
// nothing is sent anywhere; it loads from the CDN the first time it's needed (about 7 MB, then cached).
const OCR_AUTO_KEY = "opencase.ocrAuto";
const TESSERACT = {
  script: "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js",
  workerPath: "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js",
  corePath: "https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0",
  langPath: "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int"
};

/** On unless turned off in AI settings: OCR runs in the browser, so it isn't "sending to the AI" */
window.ocrAutoEnabled = function ocrAutoEnabled() {
  try { return localStorage.getItem(OCR_AUTO_KEY) !== "0"; } catch { return true; }
};
window.setOcrAuto = function setOcrAuto(on) {
  try { localStorage.setItem(OCR_AUTO_KEY, on ? "1" : "0"); } catch {}
};

let ocrWorkerPromise = null;
async function ocrWorker() {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = (async () => {
      if (!window.Tesseract) {
        await new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = TESSERACT.script;
          script.onload = resolve;
          script.onerror = () => reject(new Error("The OCR library didn't load. Check the connection and try again."));
          document.head.appendChild(script);
        });
      }
      return window.Tesseract.createWorker("eng", 1, { workerPath: TESSERACT.workerPath, corePath: TESSERACT.corePath, langPath: TESSERACT.langPath });
    })();
    ocrWorkerPromise.catch(() => { ocrWorkerPromise = null; });
  }
  return ocrWorkerPromise;
}

let ocrRunning = null;
/**
 * Reads the scanned pages of one document, or of every document, and stores the text as OCR.
 * Returns { pages, words, low, failed } or { busy: true }.
 */
window.ocrScannedPages = async function ocrScannedPages({ doc = null, quiet = false } = {}) {
  if (ocrRunning) { if (!quiet) notify("OCR is already reading pages.", "info"); return { busy: true }; }
  const todo = OcrPages.pending(caseData, doc);
  const total = todo.reduce((n, x) => n + x.pages.length, 0);
  if (!total) {
    if (!quiet) notify(doc ? "Every page of this document already has text." : "No scanned pages are waiting for OCR.", "info");
    return { pages: 0, words: 0, low: 0, failed: 0 };
  }
  const out = { pages: 0, words: 0, low: 0, failed: 0 };
  ocrRunning = (async () => {
    let worker;
    try { worker = await ocrWorker(); } catch (e) {
      if (quiet) logAI("OCR", e.message); else notify(e.message, "error");
      out.failed = total;
      return;
    }
    let n = 0;
    for (const { doc: d, label, pages } of todo) {
      for (const i of pages) {
        n += 1;
        logAI("OCR", `Reading ${label}, page ${i + 1} (${n} of ${total})…`);
        const page = d.pages[i];
        try {
          const { data } = await worker.recognize(page.imageBase64);
          const info = OcrPages.apply(page, data.text, data.confidence);
          out.pages += 1;
          out.words += info.words;
          if (OcrPages.unreliable(page)) out.low += 1;
        } catch (e) {
          out.failed += 1;
          logAI("OCR", `${label}, page ${i + 1} couldn't be read: ${e.message}`);
        }
      }
    }
    saveCaseState();
    renderAll();
  })();
  try { await ocrRunning; } finally { ocrRunning = null; }
  if (!quiet || out.pages) {
    const low = out.low ? ` ${out.low} ${out.low === 1 ? "page was" : "pages were"} hard to read, so check ${out.low === 1 ? "it" : "them"} against the image.` : "";
    const failed = out.failed ? ` ${out.failed} couldn't be read.` : "";
    notify(`OCR read ${out.pages} scanned ${out.pages === 1 ? "page" : "pages"} (${out.words} words).${low}${failed}`, out.failed && !out.pages ? "error" : "success");
  }
  return out;
};

/** The button on a document: read its scanned pages */
window.ocrDocumentAt = function ocrDocumentAt(kind, index) {
  const doc = kind === "exhibit" ? CaseDocs.exhibits(caseData)[index] : kind === "discovery" ? CaseDocs.discovery(caseData)[index] : kind === "complaint" ? CaseDocs.complaint(caseData) : CaseDocs.answer(caseData);
  if (doc) return ocrScannedPages({ doc });
};

/** The "Read scanned pages" button, when the document has pages OCR hasn't read */
window.ocrButtonHtml = function ocrButtonHtml(kind, index, doc) {
  const n = OcrPages.pending({ documents: [doc] }, doc).reduce((s, x) => s + x.pages.length, 0);
  if (!n) return "";
  return `<button type="button" class="btn-action" onclick="ocrDocumentAt('${kind}', ${index})" title="Read the text of ${n} scanned ${n === 1 ? "page" : "pages"} with OCR, in this browser">${icon("file")} Read scanned ${n === 1 ? "page" : "pages"}</button>`;
};

/**
 * The words on one page image with their boxes, for placing redactions: { words, width, height }. Uses the same
 * OCR worker as ocrScannedPages; the page's stored text is not changed.
 */
window.ocrPageWords = async function ocrPageWords(imageBase64) {
  const worker = await ocrWorker();
  const { data } = await worker.recognize(imageBase64, {}, { blocks: true });
  const size = await new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = imageBase64;
  });
  return { words: PiiScan.wordsOf(data), ...size };
};

/** The text on one picture (a cleaned-up page, for instance), read with the same OCR worker. The case isn't changed. */
window.ocrImageText = async function ocrImageText(imageBase64) {
  const worker = await ocrWorker();
  const { data } = await worker.recognize(imageBase64);
  return String(data && data.text || "").replace(/\n{3,}/g, "\n\n").trim();
};
