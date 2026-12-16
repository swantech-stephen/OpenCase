// Court rules check (#529): page and word limits, font, size, spacing and required sections from the court's local
// rules or the judge's standing order, checked against a draft. Pure logic, shared with Node tests; the window and the
// editor button are in open-court-rules.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CourtRules = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const KINDS = {
    pages: { label: "Page limit", unit: "pages" },
    words: { label: "Word limit", unit: "words" },
    font: { label: "Font" },
    fontSize: { label: "Smallest font size", unit: "pt" },
    spacing: { label: "Line spacing" },
    requires: { label: "Must include" }
  };
  const FILING_TYPES = { any: "Any filing", motion: "Motions", brief: "Briefs and responses", reply: "Replies", discovery: "Discovery motions" };
  const CHECK = "Rules change and differ by judge. Check the current local rules and the judge's standing order.";
  // A printed page at 12 pt, 1-inch margins: about 78 characters a line, 9 inches of lines
  const CHARS_PER_LINE = 78;
  const PAGE_POINTS = 9 * 72;

  const str = v => (v == null ? "" : String(v)).trim();
  const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
    thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, "twenty-five": 25,
    thirty: 30, "thirty-five": 35, forty: 40, fifty: 50 };
  const num = v => { const s = str(v).toLowerCase(); return /^\d[\d,]*$/.test(s) ? Number(s.replace(/,/g, "")) : NUMBER_WORDS[s] || 0; };

  function state(caseData) {
    if (!caseData.courtRules || typeof caseData.courtRules !== "object" || !Array.isArray(caseData.courtRules.rules)) caseData.courtRules = { rules: [] };
    return caseData.courtRules;
  }
  const list = caseData => state(caseData).rules;

  function clean(f = {}) {
    const kind = KINDS[f.kind] ? f.kind : "";
    const out = { kind, filingType: FILING_TYPES[f.filingType] ? f.filingType : "any", source: str(f.source).slice(0, 200), quote: str(f.quote).slice(0, 600) };
    if (kind === "pages" || kind === "words") out.max = Math.max(0, Number(f.max ?? f.value) || 0);
    if (kind === "fontSize") out.min = Math.max(0, Number(f.min ?? f.value) || 0);
    if (kind === "font") out.value = str(f.value).slice(0, 60);
    if (kind === "spacing") out.value = /single|1\.5|double/i.test(str(f.value)) ? str(f.value).toLowerCase().match(/single|1\.5|double/)[0] : "double";
    if (kind === "requires") out.value = str(f.value).slice(0, 120);
    return out;
  }

  function problem(r) {
    if (!r.kind) return "Choose what the rule limits.";
    if ((r.kind === "pages" || r.kind === "words") && !r.max) return "Enter the limit.";
    if (r.kind === "fontSize" && !r.min) return "Enter the size.";
    if ((r.kind === "font" || r.kind === "requires") && !r.value) return "Enter what the rule requires.";
    return "";
  }

  function add(caseData, fields) {
    const r = clean(fields);
    const err = problem(r);
    if (err) return { error: err };
    const n = list(caseData).reduce((m, x) => Math.max(m, Number(str(x.id).replace(/\D/g, "")) || 0), 0) + 1;
    const rule = { id: `CR${n}`, ...r };
    list(caseData).push(rule);
    return { rule };
  }

  function remove(caseData, id) {
    const rules = list(caseData);
    const i = rules.findIndex(r => r.id === id);
    if (i < 0) return false;
    rules.splice(i, 1);
    return true;
  }

  /** The kind of filing a draft is, from its type and title */
  function filingTypeOf(draft) {
    const s = `${str(draft && draft.type)} ${str(draft && draft.title)}`.toLowerCase();
    if (/\breply\b/.test(s)) return ["reply", "brief"];
    if (/compel|protective|discovery|deficien/.test(s) && /motion/.test(s)) return ["discovery", "motion"];
    if (/brief|response|memorandum|opposition/.test(s)) return ["brief"];
    if (/motion/.test(s)) return ["motion"];
    return [];
  }

  const applies = (rule, draft) => rule.filingType === "any" || filingTypeOf(draft).includes(rule.filingType);

  /**
   * The text a page or word limit counts: from the document's title to the signature, without the caption above it
   * or the signature block and certificate of service below it (most rules leave those out).
   */
  function countableText(text, title) {
    const t = String(text || "").replace(/\r/g, "");
    let start = 0;
    const want = str(title).toLowerCase();
    if (want) {
      const lower = t.toLowerCase();
      const half = Math.floor(lower.length * 0.6);
      let at = lower.indexOf(want), last = -1;
      while (at >= 0 && at < half) { last = at; at = lower.indexOf(want, at + 1); }
      if (last >= 0) start = last + want.length;
    }
    const rest = t.slice(start);
    const end = rest.search(/\n\s*(respectfully submitted|certificate of service)\b/i);
    return (end >= 0 ? rest.slice(0, end) : rest).trim();
  }

  const wordCount = text => (String(text || "").match(/[A-Za-z0-9][\w'’.-]*/g) || []).length;

  /** Estimated printed pages for text at a font size and line spacing (1, 1.5 or 2) */
  function estimatePages(text, { fontSize = 12, spacing = 2 } = {}) {
    const perLine = Math.round(CHARS_PER_LINE * 12 / Math.max(8, fontSize));
    const lines = String(text || "").split(/\n+/).map(p => p.trim()).filter(Boolean)
      .reduce((n, p) => n + Math.max(1, Math.ceil(p.length / perLine)) + 1, 0);
    const perPage = Math.floor(PAGE_POINTS / (fontSize * 1.15 * spacing));
    return Math.max(lines ? 1 : 0, Math.ceil(lines / perPage));
  }

  /** Font, size and spacing from the draft's own style (the outer element's inline style) */
  function formatOf(html) {
    const m = String(html || "").match(/style\s*=\s*"([^"]*)"/i);
    const style = m ? m[1] : "";
    const font = (style.match(/font-family\s*:\s*([^;]+)/i) || [])[1] || "";
    const size = (style.match(/font-size\s*:\s*([\d.]+)\s*pt/i) || [])[1];
    const lh = (style.match(/line-height\s*:\s*([\d.]+)\s*(?:;|$)/i) || [])[1];
    const spacing = lh ? Number(lh) : 1.15;
    return { font: font.split(",")[0].replace(/['"]/g, "").trim(), fontSize: size ? Number(size) : 12, lineHeight: spacing,
      spacing: spacing >= 1.9 ? "double" : spacing >= 1.4 ? "1.5" : "single" };
  }

  const SPACING_RANK = { single: 1, "1.5": 1.5, double: 2 };

  /**
   * Checks a draft ({ type, title, html, text }) against the rules that apply to it.
   * Returns { counts: { words, pages }, format, results: [{ rule, ok, message }], failed }.
   */
  function check(rules, draft) {
    const text = str(draft.text) || String(draft.html || "").replace(/<(br|\/p|\/div|\/h\d|\/li)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
    const body = countableText(text, draft.title);
    const format = formatOf(draft.html);
    const words = wordCount(body);
    const pages = estimatePages(body, { fontSize: format.fontSize, spacing: SPACING_RANK[format.spacing] || 1 });
    const results = (rules || []).filter(r => applies(r, draft)).map(rule => {
      let ok = true, message = "";
      if (rule.kind === "pages") { ok = pages <= rule.max; message = `About ${pages} page${pages === 1 ? "" : "s"} (estimated) of ${rule.max} allowed.${ok ? "" : " Shorten it, or ask leave to file more pages."}`; }
      else if (rule.kind === "words") { ok = words <= rule.max; message = `${words.toLocaleString("en-US")} words of ${rule.max.toLocaleString("en-US")} allowed.`; }
      else if (rule.kind === "font") { ok = format.font.toLowerCase() === rule.value.toLowerCase(); message = ok ? `${format.font}, as required.` : `The draft uses ${format.font || "the default font"}; the rule asks for ${rule.value}.`; }
      else if (rule.kind === "fontSize") { ok = format.fontSize >= rule.min; message = `${format.fontSize} pt; at least ${rule.min} pt required.`; }
      else if (rule.kind === "spacing") { ok = (SPACING_RANK[format.spacing] || 1) >= (SPACING_RANK[rule.value] || 2); message = ok ? `Spacing is ${format.spacing}.` : `The draft is ${format.spacing}-spaced (line height ${format.lineHeight}); the rule asks for ${rule.value}.`; }
      else if (rule.kind === "requires") { ok = text.toLowerCase().includes(rule.value.toLowerCase()); message = ok ? `Includes "${rule.value}".` : `Doesn't include "${rule.value}".`; }
      return { rule, ok, message };
    });
    return { counts: { words, pages }, format, results, failed: results.filter(r => !r.ok).length };
  }

  /**
   * Rules suggested from the text of a local rules or standing order document, each with the sentence it comes from.
   * Plain pattern matching, so it works without AI; the person accepts each one.
   */
  function suggest(text, source = "") {
    const sentences = String(text || "").replace(/\s+/g, " ").split(/(?<=[.;])\s+(?=[A-Z(])/);
    const out = [];
    const seen = new Set();
    const push = (r, quote) => {
      const key = `${r.kind}|${r.filingType}|${r.max || r.min || r.value}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push(clean({ ...r, quote: quote.trim(), source }));
    };
    const typeIn = s => (/\brepl(y|ies)\b/i.test(s) ? "reply" : /discovery/i.test(s) && /motion/i.test(s) ? "discovery" : /\bbriefs?\b|memorand|response/i.test(s) ? "brief" : /\bmotions?\b/i.test(s) ? "motion" : "any");
    const N = "(\\d[\\d,]*|[a-z]+(?:-[a-z]+)?)(?:\\s*\\((\\d[\\d,]*)\\))?";
    for (const s of sentences) {
      const lim = new RegExp(`(?:exceed|more than|longer than|limited to|maximum of|no more than)\\s+${N}\\s+(pages|words)`, "i").exec(s);
      if (lim) { const n = num(lim[2] || lim[1]); if (n) push({ kind: lim[3].toLowerCase(), max: n, filingType: typeIn(s) }, s); }
      const size = /(\d{1,2})[- ]?(?:point|pt)\b/i.exec(s);
      if (size && /font|type|print/i.test(s)) push({ kind: "fontSize", min: Number(size[1]), filingType: "any" }, s);
      const font = /\b(Times New Roman|Century Schoolbook|Book Antiqua|Garamond|Georgia|Arial|Courier New|Courier)\b/.exec(s);
      if (font) push({ kind: "font", value: font[1], filingType: "any" }, s);
      if (/double[- ]spaced|double spacing/i.test(s)) push({ kind: "spacing", value: "double", filingType: "any" }, s);
      const req = /\b(certificate of (?:conference|compliance|good faith)|proposed order)\b/i.exec(s);
      if (req && /(must|shall|required|include|attach|accompan)/i.test(s)) push({ kind: "requires", value: req[1].replace(/^./, c => c.toUpperCase()), filingType: typeIn(s) }, s);
    }
    return out;
  }

  return { KINDS, FILING_TYPES, CHECK, state, list, clean, add, remove, filingTypeOf, applies, countableText, wordCount, estimatePages, formatOf, check, suggest };
});
