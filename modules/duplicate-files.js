// Duplicate documents (issue #124): the same file uploaded twice (same SHA-256), and near-duplicates such as a
// re-scan (different file, same page text). Pure logic shared by the browser and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DuplicateFiles = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const caseDocs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const str = v => String(v == null ? "" : v);
  const isHash = h => /^[0-9a-f]{64}$/i.test(str(h));
  const MIN_TEXT = 80;   // shorter page text (a photo's caption, a blank scan) says too little to call two files the same

  /** Every SHA-256 known for a document: its stored originals and the file metadata read at upload */
  function hashesOf(doc) {
    const out = new Set();
    (doc.pages || []).forEach(p => { if (p && p.original && isHash(p.original.sha256)) out.add(p.original.sha256.toLowerCase()); });
    const meta = Array.isArray(doc.metadata) ? doc.metadata : doc.metadata ? [doc.metadata] : [];
    meta.forEach(m => { if (m && m.file && isHash(m.file.sha256)) out.add(m.file.sha256.toLowerCase()); });
    return [...out];
  }

  /** The documents in the case, each with its label, kind, index and hashes */
  function documents(caseData) {
    const seen = {};
    return caseDocs().entries(caseData).map(e => {
      const index = seen[e.kind] = (seen[e.kind] == null ? 0 : seen[e.kind] + 1);   // its index among documents of its kind
      return { doc: e.doc, kind: e.kind, index, label: str(e.doc.id) || `Document ${index + 1}`, hashes: hashesOf(e.doc) };
    });
  }

  /** The document already holding a file with this SHA-256, or null */
  function findByHash(caseData, sha256) {
    if (!isHash(sha256)) return null;
    const h = sha256.toLowerCase();
    return documents(caseData).find(d => d.hashes.includes(h)) || null;
  }

  /** A document's text with spacing, case and punctuation flattened, so a re-scan of the same pages compares equal */
  // Flattening every page of every document is the slow part on a big case, so each document's key is kept
  // until its pages change (a different array, page count or text length)
  const keyCache = new WeakMap();
  function textKey(doc) {
    const pages = doc.pages || [];
    const texts = pages.map(p => str(p && (p.rawText || p.text)));
    const sig = pages.length + ":" + texts.reduce((n, t) => n + t.length, 0);
    const hit = typeof pages === "object" && keyCache.get(pages);
    if (hit && hit.sig === sig && hit.first === texts[0]) return hit.key;
    const text = texts.join(" ").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const key = text.length >= MIN_TEXT ? text : "";
    if (typeof pages === "object") keyCache.set(pages, { sig, first: texts[0], key });
    return key;
  }

  /**
   * Groups of documents that look like copies: the same file (same hash) or the same text in different files.
   * [{ reason: "same file" | "same text", docs: [{ label, kind, index }] }]
   */
  function groups(caseData) {
    const docs = documents(caseData);
    const out = [];
    const seen = new Set();
    const byHash = new Map();
    docs.forEach(d => d.hashes.forEach(h => { if (!byHash.has(h)) byHash.set(h, []); if (!byHash.get(h).includes(d)) byHash.get(h).push(d); }));
    byHash.forEach(list => {
      if (list.length < 2) return;
      const key = list.map(d => `${d.kind}:${d.index}`).join("|");
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ reason: "same file", docs: list.map(({ label, kind, index }) => ({ label, kind, index })) });
    });
    const byText = new Map();
    docs.forEach(d => { const k = textKey(d.doc); if (k) { if (!byText.has(k)) byText.set(k, []); byText.get(k).push(d); } });
    byText.forEach(list => {
      if (list.length < 2) return;
      const key = list.map(d => `${d.kind}:${d.index}`).join("|");
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ reason: "same text", docs: list.map(({ label, kind, index }) => ({ label, kind, index })) });
    });
    return out;
  }

  /** For one document: the other documents it looks like a copy of, with why. [{ label, kind, index, reason }] */
  function copiesOf(caseData, kind, index, precomputed) {
    const all = precomputed || groups(caseData);
    const out = [];
    all.forEach(g => {
      if (!g.docs.some(d => d.kind === kind && d.index === index)) return;
      g.docs.forEach(d => { if (!(d.kind === kind && d.index === index) && !out.some(o => o.kind === d.kind && o.index === d.index)) out.push({ ...d, reason: g.reason }); });
    });
    return out;
  }

  /** Among exhibits about to be produced: pairs that are the same file or text. [{ labels: [..], reason }] */
  function inProduction(caseData, exhibitIds) {
    const ids = new Set(exhibitIds);
    return groups(caseData)
      .map(g => ({ reason: g.reason, labels: g.docs.filter(d => d.kind === "exhibit" && ids.has(d.label)).map(d => d.label) }))
      .filter(g => g.labels.length > 1);
  }

  return { hashesOf, findByHash, textKey, groups, copiesOf, inProduction, MIN_TEXT };
});
