// Shared module: DocSweep
// Big document sweep (#594): a document too long for one read is cut into page ranges sized to the model, each
// range goes to its own subagent with the same question, and what they find is merged with page cites. Each reply
// has a fixed shape (found items with a page and a word-for-word quote), so the merge is plain code: a quote that
// isn't on the pages the subagent was given is dropped, one on a neighbouring page is moved there, and the same
// quote found twice (ranges overlap by a page) is kept once.
//
// Dual-format, no DOM code: require()d by tests, imported in the browser (window.DocSweep). The run itself is
// doc-sweep-run.js; the agent's tool is agent-tool-doc-sweep.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DocSweep = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const str = v => (v == null ? "" : String(v));
  const flat = v => str(v).toLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\p{L}\p{N}"'$%#]+/gu, " ").trim();
  const pageText = pg => str(pg && (pg.rawText || pg.textExtract || pg.extractedText || pg.text));
  const CHARS_PER_TOKEN = 3.2;
  const MAX_ITEMS = 40;      // findings kept from one range
  const MAX_QUOTE = 600;

  /**
   * Pages per range: about 40% of the model's context in page text (the rest is instructions and the reply),
   * from the document's average page length. Unknown context: 8 pages. Never under 1 or over 25.
   */
  function rangeSize(pages, contextTokens) {
    const list = Array.isArray(pages) ? pages : [];
    const t = Number(contextTokens);
    if (!(t > 0)) return 8;
    const avg = Math.max(400, list.reduce((n, p) => n + pageText(p).length, 0) / Math.max(1, list.length));
    return Math.max(1, Math.min(25, Math.floor((t * CHARS_PER_TOKEN * 0.4) / avg)));
  }

  /** Page ranges [{ from, to }] (1-based, inclusive) of `size` pages, each overlapping the last by one page */
  function ranges(pageCount, size) {
    const n = Math.max(0, Math.floor(Number(pageCount) || 0));
    const s = Math.max(1, Math.floor(Number(size) || 1));
    const out = [];
    for (let from = 1; from <= n; from = out[out.length - 1].to + (s > 2 ? 0 : 1)) {
      const to = Math.min(n, from + s - 1);
      out.push({ from, to });
      if (to >= n) break;
    }
    return out;
  }

  const SCHEMA = {
    type: "json_schema",
    json_schema: {
      name: "sweep_findings", strict: true,
      schema: {
        type: "object", additionalProperties: false, required: ["items"],
        properties: {
          items: {
            type: "array",
            items: {
              type: "object", additionalProperties: false, required: ["page", "quote", "what"],
              properties: {
                page: { type: "integer", description: "The page number it is on, as labeled" },
                quote: { type: "string", description: "The exact words from that page, copied word for word" },
                what: { type: "string", description: "One short sentence: what this is and why it answers the question" }
              }
            }
          }
        }
      }
    }
  };

  /** The request for one range: the question, the document's label and the pages, each labeled with its number */
  function messages({ question, label, pages, from }) {
    const body = (Array.isArray(pages) ? pages : []).map((p, i) => `=== ${label}, Pg ${from + i} ===\n${pageText(p).trim() || "(no text on this page)"}`).join("\n\n");
    return [
      { role: "system", content: [
        "You read part of one document for a person preparing their own court case, and list every place on these pages that answers their question.",
        "For each: the page number as labeled, the exact words from that page (copied word for word, enough to show it), and one short sentence on what it is.",
        "Only these pages: don't guess about pages you weren't given. If nothing on these pages answers the question, return an empty list. Don't give legal advice.",
        "Reply with JSON only."
      ].join("\n") },
      { role: "user", content: `Question: ${str(question).trim()}\n\nPages ${from}–${from + (pages || []).length - 1} of ${label}:\n\n${body}` }
    ];
  }

  /**
   * The range's reply as findings [{ page, quote, what }], keeping only quotes that are on the pages given.
   * A quote on another page of the range is moved there. Returns { items, dropped }.
   */
  function clean(raw, { pages, from }) {
    let value = raw;
    if (typeof value === "string") { try { value = JSON.parse(value); } catch { value = null; } }
    const list = value && Array.isArray(value.items) ? value.items : Array.isArray(value) ? value : [];
    const texts = (Array.isArray(pages) ? pages : []).map(p => flat(pageText(p)));
    const items = [];
    let dropped = 0;
    for (const it of list.slice(0, MAX_ITEMS * 2)) {
      const quote = str(it && it.quote).replace(/\s+/g, " ").trim().slice(0, MAX_QUOTE);
      const q = flat(quote);
      if (q.length < 3) { dropped++; continue; }
      const said = Math.floor(Number(it.page));
      let at = said - from;
      if (!(at >= 0 && at < texts.length && texts[at].includes(q))) at = texts.findIndex(t => t.includes(q));
      if (at < 0) { dropped++; continue; }
      items.push({ page: from + at, quote, what: str(it.what).replace(/\s+/g, " ").trim().slice(0, 300) });
      if (items.length >= MAX_ITEMS) break;
    }
    return { items, dropped };
  }

  /** All ranges' findings in page order, the same quote on the same page kept once */
  function merge(lists) {
    const seen = new Set();
    const out = [];
    for (const list of Array.isArray(lists) ? lists : []) {
      for (const it of Array.isArray(list) ? list : []) {
        const key = `${it.page}|${flat(it.quote)}`;
        if (seen.has(key)) continue;
        // One quote inside another on the same page: keep the longer
        const dup = out.findIndex(o => o.page === it.page && (flat(o.quote).includes(flat(it.quote)) || flat(it.quote).includes(flat(o.quote))));
        if (dup > -1) { if (flat(it.quote).length > flat(out[dup].quote).length) out[dup] = it; seen.add(key); continue; }
        seen.add(key);
        out.push(it);
      }
    }
    return out.sort((a, b) => a.page - b.page);
  }

  return { MAX_ITEMS, SCHEMA, rangeSize, ranges, messages, clean, merge };
});
