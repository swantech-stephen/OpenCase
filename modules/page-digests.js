// Shared module: PageDigests (issue #546)
// A one- or two-line digest of every page (who, what, dates, amounts, names), written once in the background by a
// small fast model and kept with the case, so a small model browsing the documents can pick the right page from
// the outline in one step instead of reading pages to find out what is on them. Digests are keyed by a hash of the
// page's text, so a page whose text changes (OCR redone, a corrected transcript) gets a new one; nothing else is
// redone. A digest is only a pointer: answers still quote and cite the page itself.
// Pure logic (no DOM): the browser reaches it as window.PageDigests (the runner is page-digests-run.js), tests via
// require().
//
//   caseData.pageDigests = { [textHash]: { d: "digest", m: "model", at } }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PageDigests = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const isNode = typeof module === "object" && module.exports;
  const browser = () => (isNode ? require("./doc-browser") : self.DocBrowser);
  const modelJson = () => (isNode ? require("./model-json") : self.ModelJSON);

  const MIN_CHARS = 40;          // a blank page or a cover sheet gets no digest
  const PAGE_CHARS = 3000;       // of each page sent to the model
  const PER_REQUEST = 4;         // pages in one request, so a 4k-context model can still take it
  const MAX_DIGEST = 240;
  const MAX_HITS = 12;

  const str = v => (v == null ? "" : String(v));
  const squash = t => str(t).replace(/\s+/g, " ").trim();
  const pageText = pg => str(pg && (pg.rawText || pg.textExtract || pg.extractedText || pg.text));

  /** FNV-1a fingerprint of the page text (with its length), the digest's key */
  function hashText(text) {
    let h = 0x811c9dc5;
    const t = squash(text);
    for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return `${h.toString(36)}${t.length.toString(36)}`;
  }

  // Reading never adds the store to the case
  const store = caseData => (caseData && caseData.pageDigests && typeof caseData.pageDigests === "object" && !Array.isArray(caseData.pageDigests) ? caseData.pageDigests : {});
  const ensure = caseData => (caseData.pageDigests && typeof caseData.pageDigests === "object" && !Array.isArray(caseData.pageDigests) ? caseData.pageDigests : (caseData.pageDigests = {}));

  /** Every page with enough text: [{ ref, page, hash, text }] in the order a person would look */
  function pages(caseData) {
    const out = [];
    browser().documents(caseData).forEach(d => d.doc.pages.forEach((pg, i) => {
      const text = pageText(pg);
      if (squash(text).length < MIN_CHARS) return;
      out.push({ ref: d.ref, page: i + 1, hash: hashText(text), text });
    }));
    return out;
  }

  /** The digest of a page's text, or "" */
  const digestOf = (caseData, text) => { const e = store(caseData)[hashText(text)]; return e ? str(e.d) : ""; };

  /** { todo: [pages still without a digest], done, total } (the same text twice is done once) */
  function plan(caseData, list = pages(caseData)) {
    const s = store(caseData), seen = new Set(), todo = [];
    let done = 0;
    list.forEach(p => {
      if (s[p.hash]) { done += 1; return; }
      if (seen.has(p.hash)) return;
      seen.add(p.hash);
      todo.push(p);
    });
    return { todo, done, total: list.length };
  }

  /** Requests of up to PER_REQUEST pages */
  const batches = (todo, size = PER_REQUEST) => {
    const out = [];
    for (let i = 0; i < todo.length; i += size) out.push(todo.slice(i, i + size));
    return out;
  };

  const SCHEMA = {
    type: "json_schema",
    json_schema: {
      name: "page_digests",
      strict: true,
      schema: {
        type: "object",
        properties: { digests: { type: "array", items: { type: "object", properties: { n: { type: "integer" }, digest: { type: "string" } }, required: ["n", "digest"], additionalProperties: false } } },
        required: ["digests"],
        additionalProperties: false
      }
    }
  };

  function messages(batch) {
    return [
      { role: "system", content: [
        "You write a short digest of each page of a lawsuit's documents, so someone can tell what is on a page without reading it.",
        `For each page write one or two plain lines, under ${MAX_DIGEST} characters: what the page is (letter, invoice, text messages, request for admission no. 4, deposition testimony…), who is named, dates, amounts, and the main subject.`,
        "Only what the page says. No opinions, no conclusions, no advice. If a page is mostly unreadable, say so.",
        'Reply with JSON: {"digests":[{"n":1,"digest":"…"}]}, one per page, n being the page\'s number in this list.'
      ].join("\n") },
      { role: "user", content: batch.map((p, i) => `PAGE ${i + 1} (${p.ref}, Pg ${p.page}):\n${str(p.text).slice(0, PAGE_CHARS)}`).join("\n\n") }
    ];
  }

  /** The model's reply as [{ hash, digest }] for the batch (lenient: a string reply is parsed, odd items skipped) */
  function parse(reply, batch) {
    let r = reply;
    if (typeof r === "string") { const mj = modelJson(); r = mj && mj.parse ? mj.parse(r) : (() => { try { return JSON.parse(r); } catch { return null; } })(); }
    const list = r && Array.isArray(r.digests) ? r.digests : Array.isArray(r) ? r : [];
    const out = [];
    list.forEach((x, k) => {
      if (!x || typeof x !== "object") return;
      const n = Number.isInteger(Number(x.n)) && Number(x.n) >= 1 ? Number(x.n) : k + 1;
      const p = batch[n - 1];
      const d = squash(x.digest).slice(0, MAX_DIGEST);
      if (p && d && !out.some(o => o.hash === p.hash)) out.push({ hash: p.hash, digest: d });
    });
    return out;
  }

  /** Saves digests: [{ hash, digest }] */
  function apply(caseData, results, { model = "", now = Date.now() } = {}) {
    if (!results || !results.length) return 0;
    const s = ensure(caseData);
    results.forEach(r => { s[r.hash] = { d: r.digest, ...(model ? { m: str(model).slice(0, 80) } : {}), at: now }; });
    return results.length;
  }

  /** Drops digests of text no page has any more */
  function prune(caseData, list = pages(caseData)) {
    const s = store(caseData), keep = new Set(list.map(p => p.hash));
    let dropped = 0;
    Object.keys(s).forEach(h => { if (!keep.has(h)) { delete s[h]; dropped += 1; } });
    return dropped;
  }

  const status = (caseData, list = pages(caseData)) => { const p = plan(caseData, list); return { done: p.done, total: p.total, left: p.total - p.done }; };

  /** Pages whose digest shares the most words with the query: [{ ref, page, digest, score }] */
  function search(caseData, query, { max = MAX_HITS, ref = "" } = {}) {
    const words = [...new Set(squash(query).toLowerCase().split(/[^\p{L}\p{N}$.]+/u).filter(w => w.length > 2))];
    if (!words.length) return [];
    const hits = [];
    pages(caseData).forEach(p => {
      if (ref && p.ref.toLowerCase() !== str(ref).toLowerCase()) return;
      const d = digestOf(caseData, p.text);
      if (!d) return;
      const low = d.toLowerCase();
      const score = words.filter(w => low.includes(w)).length;
      if (score) hits.push({ ref: p.ref, page: p.page, digest: d, score });
    });
    return hits.sort((a, b) => b.score - a.score).slice(0, max);
  }

  return { MIN_CHARS, PER_REQUEST, MAX_DIGEST, SCHEMA, hashText, pages, digestOf, plan, batches, messages, parse, apply, prune, status, search };
});
