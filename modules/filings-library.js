// Shared module: FilingsLibrary (#620). A person's own filed documents, kept across cases as a private library to
// start new drafts from. An entry remembers the case it came from (parties, case number, court, judge), so when it
// is used in another case those are swapped for this case's and marked, and dates and amounts are marked to check.
// Pure logic; the browser keeps the library in this computer's storage, per user (open-filings-library.js).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FilingsLibrary = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const FORMAT = 1;
  const OUTCOMES = ["", "granted", "granted in part", "denied", "withdrawn", "pending", "not ruled on"];
  const str = v => (v == null ? "" : String(v));
  const STOP = new Set("a an and are as at be by for from has have in is it of on or the their this to was were with motion plaintiff defendant court".split(" "));
  const words = t => (str(t).toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter(w => !STOP.has(w));
  const decode = s => str(s).replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'");
  const textOf = html => decode(str(html).replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ")).replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escHtml = s => str(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  /** What identifies a case in a document: the bits to swap when it's reused */
  function caseFacts(caseData) {
    const ci = (caseData && caseData.caseInfo) || {};
    return { plaintiff: str(ci.plaintiff).trim(), defendant: str(ci.defendant).trim(), caseNumber: str(ci.caseNumber).trim(), county: str(ci.county).trim(), judge: str(ci.judge).trim(), courtDistrict: str(ci.courtDistrict).trim() };
  }

  const cleanTags = tags => [...new Set((Array.isArray(tags) ? tags : str(tags).split(","))
    .map(t => str(t).trim().toLowerCase()).filter(Boolean))].slice(0, 12);

  /** A library entry from a draft. `id` and `savedAt` are given by the caller so the result is predictable. */
  function entryFrom(draft, caseData, { tags = [], outcome = "", note = "", id = "", savedAt = new Date().toISOString() } = {}) {
    if (!draft || !str(draft.html).trim()) return null;
    return {
      id: id || `fl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      title: str(draft.title).trim() || "Untitled",
      type: str(draft.type),
      tags: cleanTags(tags),
      outcome: OUTCOMES.includes(str(outcome).toLowerCase()) ? str(outcome).toLowerCase() : "",
      note: str(note).trim(),
      html: str(draft.html),
      filed: draft.filed && draft.filed.at ? str(draft.filed.at) : "",
      from: caseFacts(caseData),
      savedAt
    };
  }

  /** Adds or replaces (same id) an entry; returns the new list */
  function add(items, entry) {
    if (!entry) return items.slice();
    return [entry, ...items.filter(e => e.id !== entry.id)];
  }

  /**
   * Entries matching what's asked, best first: { entry, score, why }. Title and tags count most, then the
   * document's words. `type` (a draft type or motion kind) and `tag` narrow it.
   */
  function search(items, query, { type = "", tag = "", limit = 20 } = {}) {
    const q = [...new Set(words(query))];
    const want = str(tag).toLowerCase();
    const out = [];
    (items || []).forEach(entry => {
      if (want && !entry.tags.includes(want)) return;
      const head = new Set(words(`${entry.title} ${entry.tags.join(" ")} ${entry.type}`));
      const body = new Set(words(textOf(entry.html)));
      let score = 0;
      const hits = [];
      q.forEach(w => { if (head.has(w)) { score += 3; hits.push(w); } else if (body.has(w)) score += 1; });
      if (type && (entry.type === type || entry.tags.includes(str(type).toLowerCase()))) score += 4;
      if (entry.outcome === "granted") score += 1;
      if (q.length && !score) return;
      if (!q.length && type && !(entry.type === type || entry.tags.includes(str(type).toLowerCase()))) return;
      out.push({ entry, score, why: hits.length ? `Matches ${hits.slice(0, 4).join(", ")}` : (type ? "Same kind of document" : "") });
    });
    return out.sort((a, b) => b.score - a.score || str(b.entry.savedAt).localeCompare(str(a.entry.savedAt))).slice(0, limit);
  }

  // Dates and money: case-specific, always worth a look
  const CHECK = [
    /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}\b/g,
    /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g,
    /\b\d{4}-\d{2}-\d{2}\b/g,
    /\$\s?\d[\d,]*(?:\.\d{2})?/g
  ];

  /** Runs `fn` on the text between tags only, so markup is never touched */
  const inText = (html, fn) => str(html).split(/(<[^>]*>)/).map(part => (part.startsWith("<") ? part : fn(part))).join("");

  /**
   * The entry's document for this case: the old case's names, case number, county and judge become this case's
   * (marked <mark class="fl-changed">), and dates and amounts are marked to check (<mark class="fl-check">).
   * { html, changes: [{ from, to, count }], missing: [what this case doesn't have yet], checks }
   */
  function adapt(entry, caseData) {
    const from = (entry && entry.from) || {};
    const to = caseFacts(caseData);
    const changes = [];
    const missing = [];
    let html = str(entry && entry.html);
    // Longest first, so "Harbor Storage LLC" goes before "Harbor"
    const pairs = Object.keys(from).filter(k => from[k] && from[k] !== to[k]).map(k => ({ k, a: from[k], b: to[k] })).sort((x, y) => y.a.length - x.a.length);
    const slots = [];
    pairs.forEach(({ k, a, b }) => {
      const re = new RegExp(escRe(escHtml(a)).replace(/\s+/g, "\\s+"), "gi");
      let count = 0;
      html = inText(html, t => t.replace(re, () => { count++; slots.push(b ? `<mark class="fl-changed" title="Was: ${escHtml(a)}">${escHtml(b)}</mark>` : `<mark class="fl-missing" title="Was: ${escHtml(a)}">[${k}]</mark>`); return `\u0000${slots.length - 1}\u0000`; }));
      if (count) { changes.push({ field: k, from: a, to: b, count }); if (!b) missing.push(k); }
    });
    let checks = 0;
    html = inText(html, t => CHECK.reduce((s, re) => s.replace(re, m => { checks++; slots.push(`<mark class="fl-check" title="Check this for the new case">${m}</mark>`); return `\u0000${slots.length - 1}\u0000`; }), t));
    html = html.replace(/\u0000(\d+)\u0000/g, (_, i) => slots[Number(i)]);
    return { html, changes, missing, checks };
  }

  /** Takes the marks out (once the person has checked them) */
  const unmark = html => str(html).replace(/<mark class="fl-(?:changed|check|missing)"[^>]*>([\s\S]*?)<\/mark>/g, "$1");

  /** The whole library as one file */
  function exportFile(items) {
    return JSON.stringify({ opencaseFilingsLibrary: FORMAT, exportedAt: new Date().toISOString(), items: items || [] }, null, 2);
  }

  /** Reads a library file and merges it in (same id: the newer wins). { items, added, updated } or { error } */
  function importFile(text, items) {
    let data;
    try { data = JSON.parse(str(text)); } catch { return { error: "That file isn't a filings library." }; }
    const incoming = Array.isArray(data) ? data : data && Array.isArray(data.items) ? data.items : null;
    if (!incoming) return { error: "That file isn't a filings library." };
    let list = (items || []).slice(), added = 0, updated = 0;
    incoming.forEach(e => {
      if (!e || typeof e !== "object" || !str(e.html).trim() || !str(e.id)) return;
      const clean = { id: str(e.id), title: str(e.title) || "Untitled", type: str(e.type), tags: cleanTags(e.tags), outcome: OUTCOMES.includes(str(e.outcome)) ? str(e.outcome) : "", note: str(e.note), html: str(e.html), filed: str(e.filed), from: Object.assign({ plaintiff: "", defendant: "", caseNumber: "", county: "", judge: "", courtDistrict: "" }, e.from && typeof e.from === "object" ? Object.fromEntries(Object.entries(e.from).map(([k, v]) => [k, str(v)])) : {}), savedAt: str(e.savedAt) };
      const old = list.find(x => x.id === clean.id);
      if (!old) { list.push(clean); added++; }
      else if (str(clean.savedAt) > str(old.savedAt)) { list = list.map(x => (x.id === clean.id ? clean : x)); updated++; }
    });
    return { items: list, added, updated };
  }

  /** One line about where an entry came from */
  function origin(entry) {
    const f = (entry && entry.from) || {};
    const caption = f.plaintiff || f.defendant ? `${f.plaintiff || "?"} v. ${f.defendant || "?"}` : "";
    return [caption, f.caseNumber && `No. ${f.caseNumber}`, entry && entry.filed && `filed ${entry.filed}`, entry && entry.outcome].filter(Boolean).join(", ");
  }

  return { FORMAT, OUTCOMES, caseFacts, entryFrom, add, search, adapt, unmark, exportFile, importFile, origin, textOf };
});
