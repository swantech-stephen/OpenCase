// Shared module: DiscoveryAudit
// Lets the chat agent comb an uploaded document for discovery requests the Ingest button missed: list the case's
// documents, read their pages, check a discovery document against the case (which numbered requests are in the case,
// which aren't, and which numbers the rules couldn't find at all), and add a request the agent found, in its place in
// the list. Pure logic (no DOM): the browser reaches it as window.DiscoveryAudit, server.js and tests via require().
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DiscoveryAudit = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const isNode = typeof module === "object" && module.exports;
  const ingest = () => (isNode ? require("./discovery-ingest") : self.DiscoveryIngest);
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const ocr = () => (isNode ? require("./ocr-pages") : self.OcrPages);
  const side = () => (isNode ? require("./party-side") : self.PartySide);
  const ref = () => (isNode ? require("./exhibit-ref") : self.ExhibitRef);

  const MAX_READ_CHARS = 12000;   // page text returned to the model in one call
  const SNIPPET = 160;            // request text shown per item in an audit
  const NUMBER_NAMES = { interrogatories: "Interrogatory", documentRequests: "Request for Production", admissions: "Request for Admission" };

  const str = v => (v == null ? "" : String(v));
  const clip = (text, max) => { const t = str(text).replace(/\s+/g, " ").trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };

  // --- Documents ---------------------------------------------------------------------------------

  /** Every document with pages: [{ label, kind, name, pageCount, doc }], the Answer first, then discovery, then exhibits. */
  function listDocuments(caseData) {
    const D = docs();
    const out = [];
    const answer = D.answer(caseData);
    if (answer) out.push({ label: "Answer", kind: "answer", doc: answer });
    D.discovery(caseData).forEach((doc, i) => out.push({ label: ref().discoveryLabel(doc, i), kind: "discovery", doc }));
    D.exhibits(caseData).forEach((doc, i) => out.push({ label: doc.id || `Exhibit ${i + 1}`, kind: "exhibit", doc }));
    return out.map(entry => ({
      ...entry,
      name: str(entry.doc.sourceFile || entry.doc.fileName || entry.doc.name),
      pageCount: Array.isArray(entry.doc.pages) ? entry.doc.pages.length : 0
    }));
  }

  /** The document a tool call names: its label ("Discovery 2", "Answer", "Exhibit 3", "3"), id or file name. */
  function findDocument(caseData, wanted) {
    const needle = str(wanted).trim().toLowerCase();
    if (!needle) return null;
    const list = listDocuments(caseData);
    return list.find(d => d.label.toLowerCase() === needle || str(d.doc.id).toLowerCase() === needle)
      || list.find(d => d.name && d.name.toLowerCase() === needle)
      || list.find(d => /^\d+$/.test(needle) && d.kind === "exhibit" && d.label.toLowerCase() === `exhibit ${needle}`)
      || list.find(d => d.name && needle.length >= 3 && d.name.toLowerCase().includes(needle))
      || null;
  }

  /** Page text for the model: pages `from`..`to` (1-based, inclusive), cut at `maxChars` with a note where to go on. */
  function readPages(doc, { from, to, maxChars = MAX_READ_CHARS } = {}) {
    const pages = ingest().docPages(doc);
    const first = Math.max(1, parseInt(from, 10) || 1);
    const last = Math.min(pages.length, parseInt(to, 10) || pages.length);
    let text = "";
    let lastRead = first - 1;
    for (const p of pages.slice(first - 1, last)) {
      const raw = (doc.pages || [])[p.page - 1];
      const ocrNote = ocr() ? ocr().note(raw) : "";
      const empty = raw && raw.imageBase64 && !(raw.ocr)
        ? "(no text on this page: it is a scan OCR hasn't read yet; use read_scanned_pages)"
        : "(no text on this page: it is a scan the app couldn't read)";
      const block = `--- PAGE ${p.page} ---${ocrNote ? ` ${ocrNote}` : ""}\n${p.text.trim() || empty}\n\n`;
      if (text && text.length + block.length > maxChars) break;
      text += block.length > maxChars ? `${block.slice(0, maxChars)}…\n` : block;
      lastRead = p.page;
    }
    const result = { pageCount: pages.length, pagesRead: lastRead >= first ? [first, lastRead] : [], text: text.trim() };
    if (lastRead < last) result.more = `Stopped at page ${lastRead} to keep this short. Read again from page ${lastRead + 1}.`;
    return result;
  }

  // --- Checking a document against the case ------------------------------------------------------

  /** What the document says about itself: who served the requests, whether it is a set of answers, its pages. */
  function readDoc(doc) {
    const I = ingest();
    const pages = I.docPages(doc);
    const full = pages.map(p => p.text).join("\n\n");
    const extracted = I.extractFromPages(pages);
    const described = I.describeDocument(full);
    return { I, pages, full, extracted, described };
  }

  /** Numbers missing from a run of found numbers: 1..max, with the pages they should sit between. */
  function gapsIn(found) {
    const byNumber = new Map();
    found.forEach(item => { if (item.number && !byNumber.has(item.number)) byNumber.set(item.number, item.page); });
    const numbers = [...byNumber.keys()].sort((a, b) => a - b);
    const gaps = [];
    if (!numbers.length) return gaps;
    for (let n = 1; n < numbers[numbers.length - 1]; n++) {
      if (byNumber.has(n)) continue;
      const before = numbers.filter(x => x < n).pop();
      const after = numbers.find(x => x > n);
      gaps.push({
        number: n,
        pages: [before ? byNumber.get(before) : 1, byNumber.get(after)].filter(Boolean)
      });
    }
    return gaps;
  }

  /**
   * Compares a discovery document with the case. For each numbered request the rules can read: its kind, number,
   * page, opening words and whether the case has it ("in case", "missing", or "in case, response missing" for an
   * answered request the case still shows unanswered). `gaps` lists numbers the rules skipped (1, 2, 4 found means 3
   * is probably on the pages between), which the agent then reads for itself.
   */
  function audit(caseData, doc) {
    const { I, pages, extracted, described } = readDoc(doc);
    const items = extracted.items.map(item => {
      const match = I.findExisting(caseData, item.kind, item.text);
      const status = !match ? "missing" : (item.response && match.awaiting ? "in case, response missing" : "in case");
      return { kind: item.kind, number: item.number || null, page: item.page || null, status, text: clip(item.text, SNIPPET), ...(item.response ? { hasResponse: true } : {}) };
    });
    const gaps = {};
    I.KIND_NAMES.forEach(kind => {
      const g = gapsIn(extracted.items.filter(item => item.kind === kind));
      if (g.length) gaps[kind] = g;
    });
    const blank = pages.filter(p => !p.text.trim()).map(p => p.page);
    const count = status => items.filter(i => i.status === status).length;
    return {
      pageCount: pages.length,
      servedBy: described.servedBy || extracted.servedBy || null,
      isResponse: Boolean(described.isResponse || extracted.isResponse),
      found: items.length,
      missing: count("missing"),
      responsesMissing: count("in case, response missing"),
      items,
      gaps,
      ...(blank.length ? { pagesWithoutText: blank } : {})
    };
  }

  // --- Adding a request the agent found ----------------------------------------------------------

  /** Where a request numbered `number` goes in the case's list: after the case's copy of number−1, else before number+1's. */
  function insertIndex(caseData, kind, number, extracted) {
    const I = ingest();
    const list = caseData[I.KINDS[kind].listKey] || [];
    const near = n => {
      const item = extracted.items.find(it => it.kind === kind && it.number === n);
      return item ? I.findExisting(caseData, kind, item.text) : null;
    };
    if (number > 1) {
      const before = near(number - 1);
      if (before) return before.index + 1;
    }
    const after = near(number + 1);
    if (after) return after.index;
    return list.length;
  }

  /**
   * Adds a request the agent read in `doc` to the case, or fills in its response when the case has it unanswered.
   * The text (and any response) must be in the document, so a request can't be made up. Returns
   * { action: "added" | "responded", kind, number, page, index } or { error }.
   */
  function addRequest(caseData, doc, { kind, number, text, response } = {}, { newId, label = "" } = {}) {
    const { I, pages, full, extracted, described } = readDoc(doc);
    if (!I.KINDS[kind]) return { error: `Unknown kind "${kind}". Use interrogatories, documentRequests or admissions.` };
    const clean = I.cleanText(text).trim();
    if (!clean) return { error: "Give the request's text, copied from the document." };
    const answer = I.cleanText(response).trim();

    const docText = I.squash(full);
    const docWords = new Set(I.wordsOf(full));
    if (I.supportOf(clean, docText, docWords) === "none") {
      return { error: "That text isn't in the document. Copy the request word for word from read_document, without its number." };
    }
    if (answer && I.supportOf(answer, docText, docWords) === "none") {
      return { error: "That response isn't in the document. Copy it word for word, or leave it out." };
    }

    const n = parseInt(number, 10) > 0 ? parseInt(number, 10) : null;
    const page = I.locatePage(clean, pages);
    const at = pg => (label ? (pg ? `${label}, Pg ${pg}` : label) : "");
    const answerSource = answer ? at(I.locatePage(answer, pages) || page) : "";
    const status = I.responseStatusFor(kind, answer);
    const key = I.KINDS[kind].listKey;
    if (!Array.isArray(caseData[key])) caseData[key] = [];
    const list = caseData[key];

    const match = I.findExisting(caseData, kind, clean);
    if (match) {
      if (answer && match.awaiting) {
        const item = list[match.index];
        item.response = answer;
        item.status = status;
        if (answerSource) item.responseSource = answerSource;
        return { action: "responded", kind, number: n, page, index: match.index };
      }
      return { error: `The case already has this request${match.awaiting || !answer ? "" : " with a response"}: "${clip(match.text, 120)}". Nothing to add.` };
    }

    const P = side();
    const servedBy = P.normalizeSide(described.servedBy || extracted.servedBy, P.theirSide(caseData.partyRole));
    const servedOn = described.isResponse || extracted.isResponse ? "" : str(extracted.servedOn);
    const item = kind === "admissions"
      ? { date: "", event: clean, status, response: answer, servedBy, servedOn }
      : { id: typeof newId === "function" ? newId() : `disc-${Date.now()}`, text: clean, response: answer, servedBy, status, servedOn };
    if (n) item.number = n;
    if (at(page)) item.requestSource = at(page);
    if (answerSource) item.responseSource = answerSource;
    const index = n ? insertIndex(caseData, kind, n, extracted) : list.length;
    list.splice(index, 0, item);
    return { action: "added", kind, number: n, page, index };
  }

  /** "Interrogatory 3" / "Request for Admission" for a step line. */
  function requestName(kind, number) {
    const name = NUMBER_NAMES[kind] || "Request";
    return number ? `${name} ${number}` : name;
  }

  return { MAX_READ_CHARS, listDocuments, findDocument, readPages, audit, gapsIn, insertIndex, addRequest, requestName };
});
