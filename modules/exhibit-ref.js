// Shared module: ExhibitRef
// Works out what an exhibit tag such as #[Exhibit 1, Pg 2] points at (issue #81): an exhibit, the other side's
// answer, or a discovery document, and optionally one of its pages. The labels mirror the tag dropdown
// (show-tag-dropdown.js), and looser spellings the AI or a person may write ("Ex. 1, page 2") also match.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ExhibitRef = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const caseDocs = () => (typeof module === "object" && module.exports ? require("./case-documents") : self.CaseDocs);
  /** Lowercase, one spacing style, "Ex."/"Exh." → "exhibit", "Page"/"p." → "pg", no commas or trailing dots. */
  function normalize(text) {
    return String(text ?? "")
      .toLowerCase()
      .replace(/\bex(?:h(?:ibit)?)?\.?\s*(?=\d)/g, "exhibit ")
      .replace(/\b(?:pages?|pgs?|pp?)\.?\s*(?=\d)/g, "pg ")
      .replace(/[,;:\s]+/g, " ")
      .replace(/[.\s]+$/, "")
      .trim();
  }

  /** The document the dropdown names "Discovery N" unless it has its own (non-exhibit) id. */
  function discoveryLabel(doc, index) {
    return doc && doc.id && !String(doc.id).startsWith("Exhibit") ? doc.id : `Discovery ${index + 1}`;
  }

  // The label list is rebuilt only when a document's name, page count or a page label changes. It used to be built
  // for every citation looked up: on a case with 1,900 pages that made the map and other lists take seconds.
  let kept = { sig: null, value: null };
  function signature(data) {
    const store = caseDocs();
    const one = d => (d ? `${d.id || ""}:${(d.pages || []).map(pg => (pg && pg.pageLabel) || "").join("\u0001")}` : "-");
    const answer = store.answer(data), complaint = store.complaint ? store.complaint(data) : null;
    return [store.exhibits(data).map(one).join("\u0002"), answer && Array.isArray(answer.pages) ? one(answer) : "-", complaint && Array.isArray(complaint.pages) ? one(complaint) : "-", store.discovery(data).map(one).join("\u0002")].join("\u0003");
  }

  /** Every label a tag may use, each with the place it points to. Documents first, then pages. */
  function targets(caseData) {
    const sig = signature(caseData || {});
    if (kept.sig === sig) return kept.value;
    const value = buildTargets(caseData);
    // The first label wins, as a search down the list would find it
    value.pageByKey = new Map(); value.docByKey = new Map();
    value.pages.forEach(t => { if (!value.pageByKey.has(t.key)) value.pageByKey.set(t.key, t); });
    value.docs.forEach(t => { if (!value.docByKey.has(t.key)) value.docByKey.set(t.key, t); });
    kept = { sig, value };
    return value;
  }

  function buildTargets(caseData) {
    const docs = [];
    const pages = [];
    const addDoc = (labels, target) => labels.filter(Boolean).forEach(l => docs.push({ key: normalize(l), target }));
    const addPage = (labels, target) => labels.filter(Boolean).forEach(l => pages.push({ key: normalize(l), target }));
    const data = caseData || {};

    const store = caseDocs(); // uploaded documents by tag (case-documents.js); either shape of saved case works
    store.exhibits(data).forEach((ex, index) => {
      if (!ex) return;
      addDoc([ex.id], { kind: "exhibit", index, page: null });
      (ex.pages || []).forEach((pg, page) => addPage([pg && pg.pageLabel, `${ex.id}, Pg ${page + 1}`], { kind: "exhibit", index, page }));
    });

    const answerDoc = store.answer(data);
    const answerPages = answerDoc && Array.isArray(answerDoc.pages) ? answerDoc.pages : null;
    if (answerPages) {
      addDoc(["Answer"], { kind: "answer", index: 0, page: null });
      answerPages.forEach((pg, page) => addPage([pg && pg.pageLabel, `Answer, Pg ${page + 1}`], { kind: "answer", index: 0, page }));
    }

    const complaintDoc = store.complaint ? store.complaint(data) : null;
    if (complaintDoc && Array.isArray(complaintDoc.pages)) {
      addDoc(["Complaint"], { kind: "complaint", index: 0, page: null });
      complaintDoc.pages.forEach((pg, page) => addPage([pg && pg.pageLabel, `Complaint, Pg ${page + 1}`], { kind: "complaint", index: 0, page }));
    }

    store.discovery(data).forEach((doc, index) => {
      if (!doc) return;
      const label = discoveryLabel(doc, index);
      addDoc([label, doc.id], { kind: "discovery", index, page: null });
      (doc.pages || []).forEach((pg, page) => {
        const raw = pg && pg.pageLabel ? String(pg.pageLabel).replace(/^Exhibit\s+\d+,\s*/i, `${label}, `) : "";
        addPage([raw, `${label}, Pg ${page + 1}`], { kind: "discovery", index, page });
      });
    });

    return { docs, pages };
  }

  /**
   * What a tag (the text inside #[…]) points at: { kind: "exhibit" | "answer" | "discovery", index, page }, where
   * page is a 0-based page index or null for the whole document. Null when nothing in the case matches.
   * A page that doesn't exist ("Exhibit 1, Pg 9" of a 2-page exhibit) falls back to the whole document.
   */
  function resolve(caseData, tag) {
    // A record citation ("R. 12", issue #317) points at the page of the record on appeal it numbers
    if (/^\s*(?:R|Record|ROA)\.?\s*\d/i.test(String(tag ?? ""))) {
      const appeals = typeof module === "object" && module.exports ? require("./appeals") : self.Appeals;
      const hit = appeals && appeals.resolveCite(caseData || {}, tag);
      if (hit) return { kind: hit.kind, index: hit.index, page: hit.page };
    }
    // "<document>, 04:31": a moment of a recording (issue #213); its page is the recording's
    const timed = String(tag ?? "").trim().match(/^(.*?)[,\s]+(?:at\s+)?((?:\d{1,3}:)?\d{1,2}:\d{2}(?:\.\d+)?)$/i);
    if (timed && timed[1].trim()) {
      const parts = timed[2].split(":").map(Number);
      const time = parts.reduce((sum, v) => sum * 60 + v, 0);
      const base = resolve(caseData, timed[1]);
      if (base) {
        const ex = base.kind === "exhibit" ? caseDocs().exhibits(caseData || {})[base.index] : null;
        const mediaPage = ex ? (ex.pages || []).findIndex(pg => pg && pg.media) : -1;
        return { ...base, page: base.page != null ? base.page : (mediaPage >= 0 ? mediaPage : null), time };
      }
    }
    const key = normalize(tag);
    if (!key) return null;
    const { docs, pages, pageByKey, docByKey } = targets(caseData);

    const exact = pageByKey.get(key) || docByKey.get(key);
    if (exact) return { ...exact.target };

    // "<document> msg 12": an imported conversation's numbered message (issue #212), on the page that holds it
    const mm = key.match(/^(.*?) ?msgs? ?#?(\d+)(?: ?[-–] ?\d+)?$/);
    if (mm) {
      const d = docs.find(t => t.key === mm[1].trim());
      if (!d) return null;
      const ex = d.target.kind === "exhibit" ? caseDocs().exhibits(caseData || {})[d.target.index] : null;
      const n = Number(mm[2]);
      const pageIndex = ex ? (ex.pages || []).findIndex(pg => pg && Array.isArray(pg.messageRange) && n >= pg.messageRange[0] && n <= pg.messageRange[1]) : -1;
      return { ...d.target, page: pageIndex >= 0 ? pageIndex : null };
    }

    // "<document> pg 2", "<document> pg 2-3": find the document, then the (first) page
    const m = key.match(/^(.*?) ?pg (\d+)(?: ?[-–] ?\d+)?$/);
    const base = m ? m[1].trim() : key;
    const doc = docs.find(t => t.key === base);
    if (!doc) return null;
    const pageIndex = m ? Number(m[2]) - 1 : null;
    const page = pageIndex != null && pages.find(t =>
      t.target.kind === doc.target.kind && t.target.index === doc.target.index && t.target.page === pageIndex);
    return { ...doc.target, page: page ? pageIndex : null };
  }

  return { normalize, discoveryLabel, resolve };
});
