// Free Law Project tools (issue #77): shared logic for what SuperSuit does with Doctor (bad-redaction checks and
// text from old word-processor files) and eyecite (legal citations). The services themselves run beside SuperSuit
// in Docker; server.js calls them. Pure logic shared by the browser, server.js and the tests; no DOM code.
//
//   FreeLaw.redactionFindings(doctorJson)  -> [{ page, text, bbox }], from Doctor's /utils/check-redactions/pdf/
//                                             response (x-ray counts pages from 1, as SuperSuit does)
//   FreeLaw.DOCTOR_TEXT_TYPES              -> extensions Doctor reads that the browser can't (doc, wpd, rtf...)
//   FreeLaw.citationKey(c)                 -> what makes two citations "the same" ("123 Ga. App. 456")
//   FreeLaw.groupCitations(found)          -> [{ key, label, type, caseName, year, url, places: [{ where, pinCite }] }]
//   FreeLaw.searchUrl(c)                   -> a CourtListener search for the citation
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FreeLaw = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const DOCTOR_TEXT_TYPES = ["doc", "wpd", "rtf", "html", "htm"];
  const str = v => (v == null ? "" : String(v)).trim();

  /** Doctor answers { error, results: { "<page>": [{ bbox, text }] } }, its page keys from x-ray's enumerate(pdf, start=1) */
  function redactionFindings(json) {
    const results = json && typeof json === "object" && json.results && typeof json.results === "object" ? json.results : {};
    const out = [];
    Object.keys(results).forEach(key => {
      const n = Number(key);
      if (!Number.isFinite(n)) return;
      (Array.isArray(results[key]) ? results[key] : []).forEach(r => {
        const text = str(r && r.text);
        if (!text) return;
        out.push({ page: n, text, bbox: Array.isArray(r.bbox) ? r.bbox.map(Number) : [] });
      });
    });
    return out.sort((a, b) => a.page - b.page);
  }

  const caseName = c => (str(c.plaintiff) && str(c.defendant) ? `${str(c.plaintiff)} v. ${str(c.defendant)}` : "");

  /** Short-form citations (Id., supra) point back at another one, so they are left out of the grouped list */
  const isShortForm = c => /^(IdCitation|SupraCitation|ShortCaseCitation|ReferenceCitation)$/.test(str(c && c.type));

  function citationKey(c) {
    if (str(c.volume) && str(c.reporter) && str(c.page)) return `${str(c.volume)} ${str(c.reporter)} ${str(c.page)}`;
    if (str(c.title) && str(c.reporter) && str(c.section)) return `${str(c.title)} ${str(c.reporter)} § ${str(c.section)}`;
    return str(c.corrected || c.text);
  }

  const searchUrl = c => `https://www.courtlistener.com/?q=${encodeURIComponent(`"${citationKey(c)}"`)}`;

  /** found: [{ citation, where }] — each citation as eyecite returned it, with where it was found (a page tag) */
  function groupCitations(found) {
    const byKey = new Map();
    (found || []).forEach(({ citation: c, where }) => {
      if (!c || isShortForm(c)) return;
      const key = citationKey(c);
      if (!key) return;
      let g = byKey.get(key);
      if (!g) {
        g = { key, label: key, type: /Law/.test(str(c.type)) ? "statute" : /Journal/.test(str(c.type)) ? "journal" : "case", caseName: "", year: "", url: searchUrl(c), places: [] };
        byKey.set(key, g);
      }
      if (!g.caseName && caseName(c)) g.caseName = caseName(c);
      if (!g.year && str(c.year)) g.year = str(c.year);
      if (where && !g.places.some(p => p.where === where && p.pinCite === str(c.pinCite))) g.places.push({ where, pinCite: str(c.pinCite) });
    });
    const order = { case: 0, statute: 1, journal: 2 };
    return [...byKey.values()].sort((a, b) => order[a.type] - order[b.type] || b.places.length - a.places.length || a.key.localeCompare(b.key));
  }

  /** "Smith v. Jones, 123 Ga. App. 456 (1990)" */
  const fullLabel = g => [g.caseName, g.label].filter(Boolean).join(", ") + (g.year ? ` (${g.year})` : "");

  return { DOCTOR_TEXT_TYPES, redactionFindings, citationKey, groupCitations, searchUrl, fullLabel, isShortForm };
});
