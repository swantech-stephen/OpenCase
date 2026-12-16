// Shared module: MeaningIndex (issue #450)
// Search by meaning. Every page of the case's documents is cut into passages; an embedding model (run locally in
// LM Studio) turns each passage into a vector, and a question's vector finds the passages closest in meaning, even
// when they share none of its words. This file is the pure part: cutting pages into passages, working out which
// passages still need a vector (only new or changed text does), and ranking passages against a question. The
// browser side (meaning-search.js) asks the model for vectors and keeps the index in IndexedDB.
// Pure logic (no DOM): the browser reaches it as window.MeaningIndex, tests via require().
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MeaningIndex = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const isNode = typeof module === "object" && module.exports;
  const browser = () => (isNode ? require("./doc-browser") : self.DocBrowser);

  const PASSAGE_CHARS = 1200;  // a passage: about a third of a page, small enough for one idea
  const OVERLAP_CHARS = 200;   // passages overlap so a sentence cut at the edge is whole in one of them
  const MIN_CHARS = 40;        // a page with less text than this (a blank or a cover sheet) is skipped
  const MAX_HITS = 6;

  const str = v => (v == null ? "" : String(v));
  const squash = t => str(t).replace(/\s+/g, " ").trim();
  const pageText = pg => str(pg && (pg.rawText || pg.textExtract || pg.extractedText || pg.text));

  /** A short, stable fingerprint of a passage's text (FNV-1a), so the same words keep the same vector. */
  function hashText(text) {
    let h = 0x811c9dc5;
    const t = str(text);
    for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return `${h.toString(36)}${t.length.toString(36)}`;
  }

  /** One page's text cut into overlapping passages, broken at a sentence or a space where it can be. */
  function cut(text) {
    const t = squash(text);
    if (t.length < MIN_CHARS) return [];
    if (t.length <= PASSAGE_CHARS) return [t];
    const out = [];
    let start = 0;
    while (start < t.length) {
      let end = Math.min(t.length, start + PASSAGE_CHARS);
      if (end < t.length) {
        const window = t.slice(start + PASSAGE_CHARS / 2, end);
        const stop = Math.max(window.lastIndexOf(". "), window.lastIndexOf("? "), window.lastIndexOf("! "));
        const space = window.lastIndexOf(" ");
        const at = stop >= 0 ? stop + 1 : space;
        if (at > 0) end = start + PASSAGE_CHARS / 2 + at;
      }
      out.push(t.slice(start, end).trim());
      if (end >= t.length) break;
      start = Math.max(start + 1, end - OVERLAP_CHARS);
      // start on a word
      const sp = t.indexOf(" ", start);
      if (sp > start && sp - start < 40) start = sp + 1;
    }
    return out.filter(p => p.length >= MIN_CHARS);
  }

  /**
   * Every passage of every document with pages: [{ hash, text, ref, kind, index, page (1-based), label }].
   * label is the citation the document browser uses ("Discovery 2, Pg 3").
   */
  function passages(caseData) {
    const out = [];
    browser().documents(caseData).forEach(d => {
      d.doc.pages.forEach((pg, i) => {
        cut(pageText(pg)).forEach(text => out.push({ hash: hashText(text), text, ref: d.ref, kind: d.kind, index: d.index || 0, page: i + 1, label: `${d.ref}, Pg ${i + 1}` }));
      });
    });
    return out;
  }

  /** An empty index for one embedding model. vectors: { hash: number[] | Float32Array } */
  const empty = model => ({ model: str(model), dims: 0, vectors: {} });

  /** The index to use with `model`: the stored one, or an empty one when it was made with another model. */
  function forModel(index, model) {
    return index && typeof index === "object" && index.model === str(model) && index.vectors && typeof index.vectors === "object" ? index : empty(model);
  }

  /**
   * What an update has to do: { todo: passages needing a vector (one per distinct text), drop: hashes no page has
   * any more, indexed, total }. Text that hasn't changed keeps its vector, wherever its page moved.
   */
  function plan(list, index) {
    const have = (index && index.vectors) || {};
    const wanted = new Set();
    const todo = [];
    list.forEach(p => {
      if (wanted.has(p.hash)) return;
      wanted.add(p.hash);
      if (!have[p.hash]) todo.push(p);
    });
    const drop = Object.keys(have).filter(h => !wanted.has(h));
    return { todo, drop, indexed: wanted.size - todo.length, total: wanted.size };
  }

  /** Stores vectors from the model ([{ hash, vector }]) and removes dropped ones. Returns the index. */
  function apply(index, results = [], drop = []) {
    results.forEach(r => {
      if (!r || !r.hash || !r.vector || !r.vector.length) return;
      if (!index.dims) index.dims = r.vector.length;
      if (r.vector.length !== index.dims) return; // another model's size: never mixed in
      index.vectors[r.hash] = r.vector;
    });
    drop.forEach(h => { delete index.vectors[h]; });
    return index;
  }

  function cosine(a, b) {
    if (!a || !b || a.length !== b.length || !a.length) return 0;
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
    return na && nb ? dot / Math.sqrt(na * nb) : 0;
  }

  const STOP = new Set("the a an and or of to in on at by for with from as is was were be been are it its that this these those their there his her he she they them we our you your not no do does did has have had any all which who what when where why how than then into upon about".split(" "));
  const words = t => (str(t).toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => w.length > 2 && !STOP.has(w));

  /** The sentence of a passage that shares the most words with the question, or its opening. */
  function bestLine(text, query, max = 220) {
    const q = new Set(words(query));
    const sentences = squash(text).split(/(?<=[.?!])\s+/).filter(Boolean);
    let best = sentences[0] || "";
    let score = -1;
    sentences.forEach(s => { const n = new Set(words(s).filter(w => q.has(w))).size; if (n > score) { score = n; best = s; } });
    return best.length > max ? `${best.slice(0, max - 1)}…` : best;
  }

  /**
   * The passages closest in meaning to the question's vector, best first, one per page:
   * [{ page: label, ref, kind, index, pageNumber, line, score }]. `ref` keeps to one document; `min` drops weak
   * matches (cosine similarity, 0–1).
   */
  function search(index, list, queryVector, { query = "", max = MAX_HITS, ref = "", min = 0.2 } = {}) {
    if (!index || !index.vectors || !queryVector || !queryVector.length) return [];
    const wanted = str(ref).trim().toLowerCase();
    const scored = [];
    list.forEach(p => {
      if (wanted && p.ref.toLowerCase() !== wanted) return;
      const v = index.vectors[p.hash];
      if (!v) return;
      const score = cosine(queryVector, v);
      if (score >= min) scored.push({ p, score });
    });
    scored.sort((a, b) => b.score - a.score);
    const out = [];
    const pages = new Set();
    for (const { p, score } of scored) {
      if (pages.has(p.label)) continue;
      pages.add(p.label);
      out.push({ page: p.label, ref: p.ref, kind: p.kind, index: p.index, pageNumber: p.page, line: bestLine(p.text, query), score: Math.round(score * 1000) / 1000 });
      if (out.length >= max) break;
    }
    return out;
  }

  /** How far the index covers the case: { indexed, total, missing, model } */
  function status(index, list) {
    const pl = plan(list, index);
    return { indexed: pl.indexed, total: pl.total, missing: pl.todo.length, model: (index && index.model) || "" };
  }

  return { PASSAGE_CHARS, OVERLAP_CHARS, MAX_HITS, hashText, cut, passages, empty, forModel, plan, apply, cosine, bestLine, search, status };
});
