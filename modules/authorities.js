// Table of authorities and table of contents for a brief (#601). Pure logic, shared with the tests: find every
// case, statute and rule a draft cites, fold short forms ("Id.", "123 F.3d at 460") into the full citation, and
// list each one alphabetically with the pages it's cited on. Which page a piece of text lands on is measured by
// the page (open-authorities.js) and handed in, so this file has no DOM code.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Authorities = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const KINDS = [
    { kind: "case", title: "Cases" },
    { kind: "statute", title: "Statutes" },
    { kind: "rule", title: "Rules" },
    { kind: "other", title: "Other Authorities" }
  ];
  const PASSIM = 6; // cited on this many pages or more: "passim"

  const REPORTER = String.raw`U\.\s?S\.|S\.\s?Ct\.|L\.\s?Ed\.(?:\s?2d)?|F\.\s?(?:Supp\.\s?)?(?:[234]d|4th)?|F\.\s?App'?x|Fed\.\s?Appx\.?|B\.R\.|Ga\.(?:\s?App\.)?|S\.E\.(?:\s?2d)?|So\.(?:\s?[23]d)?|N\.E\.(?:\s?[23]d)?|N\.W\.(?:\s?2d)?|S\.W\.(?:\s?[23]d)?|P\.(?:\s?[23]d)?|A\.(?:\s?[23]d)?|Cal\.\s?(?:App\.\s?)?(?:[2-5](?:d|th))?|N\.Y\.(?:\s?[23]d)?|Ill\.(?:\s?2d)?|WL`;
  const FULL_RE = new RegExp(String.raw`\b(\d{1,4})\s+(${REPORTER})\s+(\d{1,7})\b(?!\s*at\b)`, "g");
  const SHORT_RE = new RegExp(String.raw`\b(\d{1,4})\s+(${REPORTER})\s+at\s+\*?\d`, "g");
  const ID_RE = /(?<![A-Za-z])[Ii]d\.(?=[\s,;)]|$)/g;
  const OCGA_RE = /O\.\s?C\.\s?G\.\s?A\.\s?(?:§§?|sec(?:tion)?\.?)\s*(\d{1,2}-\d{1,3}[A-Za-z]?-\d{1,4}(?:\.\d+)?)/g;
  const USC_RE = /\b(\d{1,2})\s+U\.\s?S\.\s?C\.(?:A\.)?\s*§§?\s*(\d+[a-z]?(?:-\d+)?)/g;
  const CFR_RE = /\b(\d{1,2})\s+C\.\s?F\.\s?R\.\s*§?\s*(\d+(?:\.\d+)?)/g;
  const FRULE_RE = /\bFed(?:eral|\.)\s?R(?:ule|\.)\s?(?:of\s)?(Civ(?:il|\.)\s?P(?:rocedure|\.)?|Evid(?:ence|\.)?|App(?:ellate|\.)\s?P(?:rocedure|\.)?|Crim(?:inal|\.)\s?P(?:rocedure|\.)?|Bankr(?:uptcy|\.)\s?P(?:rocedure|\.)?)\s*(\d{1,4}(?:\.\d+)?)/g;
  const LOCAL_RE = /\b(L(?:ocal)?\.?\s?R(?:ule)?\.?|Uniform\s+(?:Superior|State|Magistrate)\s+Court\s+Rule|USCR)\s*(\d{1,3}(?:\.\d+)*)/g;

  const squash = s => String(s || "").replace(/\s+/g, " ").trim();
  const reporterKey = r => squash(r).replace(/\s/g, "");
  const FRULE_NAMES = [[/^Civ/i, "Fed. R. Civ. P."], [/^Evid/i, "Fed. R. Evid."], [/^App/i, "Fed. R. App. P."], [/^Crim/i, "Fed. R. Crim. P."], [/^Bankr/i, "Fed. R. Bankr. P."]];

  // "Smith v. Jones," just before a citation
  function nameBefore(text, start) {
    // Only since the last sentence: "proper. Smith v." or "INTRODUCTION. See Smith v." (not "Corp." or "U.S.")
    const before = text.slice(Math.max(0, start - 200), start).split(/(?:\b[a-z]{2,}|\b[A-Z]{3,}|[\d)])[.!?;:]\s+|\n/).pop();
    const m = before.match(/([A-Z][\w.'&-]*(?:,?\s+(?:[A-Z][\w.'&-]*|of|the|and|for|&)){0,7}?\s+v\.?\s+(?:[A-Za-z][\w.'&-]*,?\s+){0,8}?[A-Za-z][\w.'&-]*\.?),?\s*$/)
      || before.match(/((?:In re|Ex parte)\s+(?:[A-Z][\w.'&-]*,?\s+){0,5}?[A-Z][\w.'&-]*\.?),?\s*$/);
    if (!m) return "";
    return m[1].replace(/^(?:(?:See|see|Cf\.|cf\.|Also|also|But|but|and|accord|Accord|E\.g\.|e\.g\.|Compare|compare|with|In|The)\s+)+(?=[A-Z])/, "")
      .replace(/^(?:also|but|see)\s+/i, "").replace(/,$/, "").trim();
  }
  // " , 460 (11th Cir. 2000)" after the page: the court-and-year parenthetical
  function parenAfter(text, end) {
    const m = text.slice(end, end + 80).match(/^(?:,\s*(?:at\s*)?\*?[\d\-–, n.*]+)?\s*(\([^()]*\d{4}\))/);
    return m ? m[1] : "";
  }

  /** Every citation in the text, in order: { kind, key, label, start, short } */
  function find(text) {
    text = String(text || "");
    const hits = [];
    for (const m of text.matchAll(FULL_RE)) {
      const name = nameBefore(text, m.index), cite = `${m[1]} ${squash(m[2])} ${m[3]}`;
      const paren = parenAfter(text, m.index + m[0].length);
      hits.push({ kind: "case", key: `${m[1]} ${reporterKey(m[2])} ${m[3]}`, vol: `${m[1]} ${reporterKey(m[2])}`, name,
        label: `${name ? name + ", " : ""}${cite}${paren ? " " + paren : ""}`, start: m.index });
    }
    for (const m of text.matchAll(SHORT_RE)) hits.push({ kind: "case", short: "vol", vol: `${m[1]} ${reporterKey(m[2])}`, start: m.index });
    for (const m of text.matchAll(ID_RE)) hits.push({ short: "id", start: m.index });
    for (const m of text.matchAll(OCGA_RE)) hits.push({ kind: "statute", key: `ocga ${m[1]}`, label: `O.C.G.A. § ${m[1]}`, start: m.index });
    for (const m of text.matchAll(USC_RE)) hits.push({ kind: "statute", key: `usc ${m[1]} ${m[2]}`, label: `${m[1]} U.S.C. § ${m[2]}`, start: m.index });
    for (const m of text.matchAll(CFR_RE)) hits.push({ kind: "other", key: `cfr ${m[1]} ${m[2]}`, label: `${m[1]} C.F.R. § ${m[2]}`, start: m.index });
    for (const m of text.matchAll(FRULE_RE)) {
      const set = (FRULE_NAMES.find(([re]) => re.test(m[1])) || [, "Fed. R."])[1];
      hits.push({ kind: "rule", key: `${set} ${m[2]}`, label: `${set} ${m[2]}`, start: m.index });
    }
    for (const m of text.matchAll(LOCAL_RE)) {
      const uniform = /uniform|uscr/i.test(m[1]), which = /State/.test(m[1]) ? "State" : /Magistrate/.test(m[1]) ? "Magistrate" : "Superior";
      const label = uniform ? `Uniform ${which} Court Rule ${m[2]}` : `Local Rule ${m[2]}`;
      hits.push({ kind: "rule", key: label.toLowerCase(), label, start: m.index });
    }
    hits.sort((a, b) => a.start - b.start);
    // Fold short forms into the full citation they point back to
    const out = [];
    let last = null;
    const byVol = new Map();
    for (const h of hits) {
      if (h.short === "id") { if (last) out.push({ ...last, start: h.start, short: "id" }); continue; }
      if (h.short === "vol") {
        const full = byVol.get(h.vol);
        if (full) { last = full; out.push({ ...full, start: h.start, short: "vol" }); }
        continue;
      }
      if (h.kind === "case") byVol.set(h.vol, h);
      // A pin cite's year can read like a page ("2019 WL 123456, at *2"): leave as is
      last = h;
      out.push(h);
    }
    return out;
  }

  const sortKey = label => String(label || "").toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9 ]/g, "");
  function statuteOrder(a, b) {
    const na = String(a.label).match(/\d+/g) || [], nb = String(b.label).match(/\d+/g) || [];
    // Federal before state
    const rank = k => k.startsWith("usc") ? 0 : 1;
    if (rank(a.key) !== rank(b.key)) return rank(a.key) - rank(b.key);
    for (let i = 0; i < Math.max(na.length, nb.length); i++) {
      const d = Number(na[i] || 0) - Number(nb[i] || 0);
      if (d) return d;
    }
    return 0;
  }

  /**
   * The table from text already split into pages (pages[0] is page 1), or from { text, page } pieces.
   * Returns [{ kind, title, entries: [{ label, pages, passim }] }] with only the groups that have entries.
   */
  function table(pages, { firstPage = 1 } = {}) {
    const pieces = (pages || []).map((p, i) => typeof p === "string" ? { text: p, page: i + firstPage } : { text: p.text, page: Number(p.page) || i + firstPage });
    // One pass over the whole brief, so a short form on page 5 finds its full citation on page 2
    let all = "";
    const starts = pieces.map(piece => { const at = all.length; all += String(piece.text || "") + "\n\n"; return at; });
    const pageAt = pos => { let i = 0; while (i + 1 < starts.length && starts[i + 1] <= pos) i++; return pieces[i].page; };
    const entries = new Map();
    {
      for (const h of find(all)) {
        const piece = { page: pageAt(h.start) };
        let e = entries.get(h.key);
        if (!e) { e = { kind: h.kind, key: h.key, label: h.label, pages: new Set() }; entries.set(h.key, e); }
        // The fullest label wins (one with the case name and court)
        if (!h.short && h.label.length > e.label.length) e.label = h.label;
        e.pages.add(piece.page);
      }
    }
    return KINDS.map(({ kind, title }) => {
      const list = [...entries.values()].filter(e => e.kind === kind).map(e => {
        const ps = [...e.pages].sort((a, b) => a - b);
        return { label: e.label, key: e.key, pages: ps, passim: ps.length >= PASSIM };
      });
      list.sort(kind === "statute" ? statuteOrder : (a, b) => sortKey(a.label).localeCompare(sortKey(b.label)));
      return { kind, title, entries: list };
    }).filter(g => g.entries.length);
  }

  const pagesText = e => e.passim ? "passim" : e.pages.join(", ");
  const count = groups => (groups || []).reduce((n, g) => n + g.entries.length, 0);

  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const italicName = label => {
    // The case name in italics, the rest plain
    const m = String(label).match(/^(.+?\bv\.?\s.+?|(?:In re|Ex parte)\s.+?),\s(\d.*)$/);
    return m ? `<em>${esc(m[1])}</em>, ${esc(m[2])}` : esc(label);
  };
  const line = (text, page, cls = "") => `<p class="toa-line${cls ? " " + cls : ""}"><span class="toa-text">${text}</span><span class="toa-dots" aria-hidden="true"></span><span class="toa-page">${esc(page)}</span></p>`;

  /** The table of contents from headings [{ text, level, page }] */
  function contentsHtml(headings) {
    if (!(headings || []).length) return "";
    return `<h2 class="toa-title">TABLE OF CONTENTS</h2>${headings.map(h => line(esc(squash(h.text)), h.page, `toa-level-${Math.min(4, Math.max(1, Number(h.level) || 1))}`)).join("")}`;
  }
  function authoritiesHtml(groups) {
    if (!count(groups)) return "";
    return `<h2 class="toa-title">TABLE OF AUTHORITIES</h2>${groups.map(g => `<h3 class="toa-group">${esc(g.title)}</h3>${g.entries.map(e => line(g.kind === "case" ? italicName(e.label) : esc(e.label), pagesText(e))).join("")}`).join("")}`;
  }
  /** One block to put at the top of the brief; `data-toa` lets "Update" find and replace it */
  function html({ headings = [], groups = [], exhibits: ex = [], estimated = true } = {}) {
    const parts = [contentsHtml(headings), authoritiesHtml(groups), exhibitsHtml(ex)].filter(Boolean);
    if (!parts.length) return "";
    return `<div class="toa-block" data-toa="1">${parts.join("")}${estimated ? `<p class="toa-note" data-toa-note="1">Page numbers are estimated from the editor's page size. Check them against the printed copy before filing, and delete this note.</p>` : ""}<p class="toa-break" style="page-break-after: always; break-after: page;"></p></div>`;
  }

  // --- Index of exhibits (#609) ------------------------------------------------------------------
  const EXHIBIT_RE = /\b(?:Exhibit|Exh?\.)\s*#?\s*(\d{1,4}[A-Z]?|[A-Z]{1,2})\b(?![-\w])/g;
  const browser = () => (typeof module === "object" && module.exports ? require("./doc-browser") : self.DocBrowser);
  /**
   * Every exhibit the brief cites, in exhibit order: [{ label: "Exhibit 3", title, pages, missing }].
   * `missing` is true when the case has no such exhibit.
   */
  function exhibits(pages, caseData, { firstPage = 1 } = {}) {
    const pieces = (pages || []).map((p, i) => typeof p === "string" ? { text: p, page: i + firstPage } : { text: p.text, page: Number(p.page) || i + firstPage });
    const found = new Map();
    for (const piece of pieces) {
      for (const m of String(piece.text || "").matchAll(EXHIBIT_RE)) {
        const id = m[1].toUpperCase();
        if (!found.has(id)) found.set(id, new Set());
        found.get(id).add(piece.page);
      }
    }
    const B = caseData ? browser() : null;
    const list = [...found].map(([id, ps]) => {
      const label = `Exhibit ${id}`;
      const d = B ? B.find(caseData, label) : null;
      const doc = d && d.doc;
      const title = doc ? squash(doc.userDesc || doc.description || (B.titleOf ? B.titleOf(doc) : "") || doc.sourceFile || doc.fileName || "") : "";
      return { label, id, title, pages: [...ps].sort((a, b) => a - b), missing: !!caseData && !d };
    });
    const num = id => /^\d/.test(id) ? [0, parseInt(id, 10), id] : [1, 0, id];
    list.sort((a, b) => { const x = num(a.id), y = num(b.id); return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]); });
    return list.map(({ id, ...e }) => e);
  }
  const exhibitLine = e => `${e.label}${e.title ? ": " + e.title : ""}${e.missing ? " (not in the case)" : ""}`;
  function exhibitsHtml(list) {
    if (!(list || []).length) return "";
    return `<h2 class="toa-title">INDEX OF EXHIBITS</h2>${list.map(e => line(esc(exhibitLine(e)), e.pages.join(", "), e.missing ? "toa-missing" : "")).join("")}`;
  }

  /** Plain text of the tables, for the agent */
  function text({ headings = [], groups = [], exhibits: ex = [] } = {}) {
    const out = [];
    if (headings.length) out.push("TABLE OF CONTENTS", ...headings.map(h => `${"  ".repeat(Math.max(0, (h.level || 1) - 1))}${squash(h.text)} .... ${h.page}`));
    if (count(groups)) {
      out.push("TABLE OF AUTHORITIES");
      for (const g of groups) out.push(g.title, ...g.entries.map(e => `  ${e.label} .... ${pagesText(e)}`));
    }
    if ((ex || []).length) out.push("INDEX OF EXHIBITS", ...ex.map(e => `  ${exhibitLine(e)} .... ${e.pages.join(", ")}`));
    return out.join("\n");
  }

  /** Does a heading look like a brief's section heading? (h1–h4, or a short all-bold paragraph) */
  function isHeadingText(textIn, { tag = "", bold = false } = {}) {
    const t = squash(textIn);
    if (!t || t.length > 160) return false;
    if (/^h[1-4]$/i.test(tag)) return true;
    return bold && /^(?:[IVXLC]+\.|[A-Z]\.|\d+\.|[a-z]\.|ARGUMENT|INTRODUCTION|CONCLUSION|STATEMENT|BACKGROUND|STANDARD|SUMMARY)/.test(t);
  }

  return { KINDS, PASSIM, find, table, exhibits, exhibitsHtml, pagesText, count, contentsHtml, authoritiesHtml, html, text, isHeadingText, nameBefore };
});
