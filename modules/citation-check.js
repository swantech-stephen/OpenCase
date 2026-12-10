// Citation checker (issue #211): turns CourtListener's citation-lookup results into findings, checks that the
// case name and year written in the draft match the case the citation points to, and scans for statute
// citations (O.C.G.A., U.S.C.) that CourtListener does not check. Pure logic shared by the browser and tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./ga-law-library"));
  else root.CitationCheck = factory(root.GaLawLibrary);
})(typeof self !== "undefined" ? self : this, function (GaLawLibrary) {
  const STATUS = {
    found: { label: "Found", blocking: false },
    mismatch: { label: "Check the name or year", blocking: true },
    not_found: { label: "Not found", blocking: true },
    ambiguous: { label: "More than one match", blocking: false },
    invalid: { label: "Not a real reporter or volume", blocking: true },
    unchecked: { label: "Not checked", blocking: false },
    statute: { label: "Statute", blocking: false },
    statute_invalid: { label: "No such title", blocking: true }
  };
  const STOP = new Set(["v", "vs", "the", "of", "and", "in", "re", "inc", "llc", "co", "corp", "ltd", "a", "an", "et", "al", "state", "ex", "rel"]);

  const tokens = s => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(t => t.length > 1 && !STOP.has(t));

  // The "X v. Y," written just before a citation, if there is one.
  function nameBefore(text, start) {
    const before = String(text || "").slice(Math.max(0, start - 160), start);
    const m = before.match(/([A-Z][\w.'&-]*(?:\s+[\w.'&-]+){0,8}?\s+v\.?\s+[\w.'&-]+(?:\s+[\w.'&-]+){0,8}?),?\s*$/);
    if (m) return m[1].replace(/^(?:See|see|Cf\.|cf\.|In|Also|also|But|but|and|accord|Accord)\s+/, "").trim();
    const re = before.match(/(In re\s+[\w.'&-]+(?:\s+[\w.'&-]+){0,5}?),?\s*$/);
    return re ? re[1].trim() : "";
  }
  const yearAfter = (text, end) => {
    const m = String(text || "").slice(end, end + 60).match(/^[^()]{0,30}\(([^)]*?)(\d{4})\)/);
    return m ? m[2] : "";
  };
  function nameMatches(written, actual) {
    const a = tokens(written), b = new Set(tokens(actual));
    if (!a.length || !b.size) return true;
    return a.filter(t => b.has(t)).length / a.length >= 0.5;
  }

  // CourtListener's results (array of { citation, start_index, end_index, status, error_message, clusters }).
  function fromLookup(text, results) {
    return (Array.isArray(results) ? results : []).map(r => {
      const start = Number(r.start_index) || 0, end = Number(r.end_index) || start;
      const clusters = (r.clusters || []).map(c => ({
        name: c.case_name || c.case_name_full || "",
        year: String(c.date_filed || "").slice(0, 4),
        url: c.absolute_url ? (/^https?:/.test(c.absolute_url) ? c.absolute_url : `https://www.courtlistener.com${c.absolute_url}`) : ""
      }));
      const f = { citation: r.citation || String(text).slice(start, end), start, end, writtenName: nameBefore(text, start), writtenYear: yearAfter(text, end), matches: clusters, note: "" };
      const code = Number(r.status);
      if (code === 200 && clusters.length) {
        const c = clusters[0], problems = [];
        if (f.writtenName && !nameMatches(f.writtenName, c.name)) problems.push(`the draft says "${f.writtenName}" but this citation is ${c.name}`);
        if (f.writtenYear && c.year && f.writtenYear !== c.year) problems.push(`the draft says ${f.writtenYear} but it was decided in ${c.year}`);
        f.status = problems.length ? "mismatch" : "found";
        f.note = problems.length ? problems.join("; ") : `${c.name}${c.year ? ` (${c.year})` : ""}`;
      } else if (code === 300) { f.status = "ambiguous"; f.note = "More than one case has this citation: check which one you mean."; }
      else if (code === 404 || (code === 200 && !clusters.length)) { f.status = "not_found"; f.note = "No case has this citation. It may be wrong or made up."; }
      else if (code === 400) { f.status = "invalid"; f.note = r.error_message || "That reporter or volume doesn't exist."; }
      else { f.status = "unchecked"; f.note = r.error_message || "CourtListener didn't check this one (too many citations at once)."; }
      return f;
    });
  }

  // Case citations found locally, for when CourtListener can't be reached: listed as not checked.
  const CASE_RE = /\b(\d{1,4})\s+(U\.\s?S\.|S\.\s?Ct\.|L\.\s?Ed\.(?:\s?2d)?|F\.(?:\s?[234]d|\.\s?Supp\.(?:\s?[23]d)?)?|F\.\s?Supp\.(?:\s?[23]d)?|Ga\.(?:\s?App\.)?|S\.E\.(?:2d)?|So\.\s?(?:2d|3d)?|N\.E\.(?:2d|3d)?|N\.W\.(?:2d)?|S\.W\.(?:2d|3d)?|P\.(?:2d|3d)?|A\.(?:2d|3d)?|Cal\.\s?(?:App\.\s?)?(?:\d)?(?:th|d)?)\s+(\d{1,5})\b/g;
  function localCases(text) {
    return [...String(text || "").matchAll(CASE_RE)].map(m => ({
      citation: m[0], start: m.index, end: m.index + m[0].length, writtenName: nameBefore(text, m.index), writtenYear: yearAfter(text, m.index + m[0].length),
      matches: [], status: "unchecked", note: "Citation checking isn't available, so this wasn't checked."
    }));
  }

  const OCGA_RE = /O\.\s?C\.\s?G\.\s?A\.\s?(?:§§?|sec(?:tion)?\.?)\s*(\d{1,2})-(\d{1,3}[A-Za-z]?)-(\d{1,4}(?:\.\d+)?)/g;
  const USC_RE = /\b(\d{1,2})\s+U\.\s?S\.\s?C\.(?:A\.)?\s*§§?\s*(\d+[a-z]?(?:-\d+)?)/g;
  function statutes(text) {
    const titles = new Set(((GaLawLibrary && GaLawLibrary.TITLES) || []).map(t => t[0]));
    const known = new Map(((GaLawLibrary && GaLawLibrary.SECTIONS) || []).map(s => [s[0], s[1]]));
    const out = [];
    for (const m of String(text || "").matchAll(OCGA_RE)) {
      const section = `${m[1]}-${m[2]}-${m[3]}`, title = Number(m[1]);
      const f = { citation: m[0], start: m.index, end: m.index + m[0].length, matches: [], section };
      if (titles.size && !titles.has(title)) { f.status = "statute_invalid"; f.note = `O.C.G.A. has no Title ${title}.`; }
      else { f.status = "statute"; f.note = known.has(section) ? `${known.get(section)} (in the law library)` : "Check the section text before filing."; }
      f.url = `https://law.justia.com/codes/georgia/title-${title}/`;
      out.push(f);
    }
    for (const m of String(text || "").matchAll(USC_RE)) {
      out.push({ citation: m[0], start: m.index, end: m.index + m[0].length, matches: [], status: "statute", note: "Check the section text before filing.", url: `https://www.law.cornell.edu/uscode/text/${m[1]}/${m[2]}` });
    }
    return out;
  }

  // All findings in the order they appear. `lookup` is CourtListener's result array, or null when unavailable.
  function check(text, lookup) {
    const cases = lookup ? fromLookup(text, lookup) : localCases(text);
    return cases.concat(statutes(text)).sort((a, b) => a.start - b.start).map(f => ({ ...f, label: STATUS[f.status].label, blocking: STATUS[f.status].blocking }));
  }
  const blocking = findings => (findings || []).filter(f => f.blocking);
  function summarize(findings) {
    const n = {}; for (const f of findings || []) n[f.status] = (n[f.status] || 0) + 1;
    const parts = Object.keys(STATUS).filter(k => n[k]).map(k => `${n[k]} ${STATUS[k].label.toLowerCase()}`);
    return parts.length ? parts.join(", ") : "No citations found.";
  }
  const hasCitations = text => localCases(text).length > 0 || statutes(text).length > 0;
  function hashText(text) { let h = 5381; const s = String(text || ""); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h >>> 0); }

  return { STATUS, check, fromLookup, localCases, statutes, blocking, summarize, hasCitations, hashText, nameBefore, nameMatches };
});
