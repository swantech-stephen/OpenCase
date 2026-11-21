// Law and procedural-rule references for # / § citation tags.
// The Georgia library (titles, sections, uniform rules) lives in ga-law-library.js; this module merges
// it with the federal rules and any custom statutes saved on the case, and provides ranked search.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./ga-law-library"));
  else root.LawReferences = factory(root.GaLawLibrary);
})(typeof self !== "undefined" ? self : this, function (GaLawLibrary) {
  const CORNELL = "https://www.law.cornell.edu/rules/frcp/rule_";
  const FEDERAL = [
    ["8", "8", "General Rules of Pleading (Claim for Relief)"],
    ["9", "9", "Pleading Special Matters (Fraud, Mistake)"],
    ["11", "11", "Signing Pleadings, Representations, Sanctions"],
    ["12b6", "12", "Failure to State a Claim upon Which Relief Can Be Granted", "12(b)(6)"],
    ["15", "15", "Amended and Supplemental Pleadings"],
    ["26", "26", "Duty to Disclose; General Provisions Governing Discovery"],
    ["30", "30", "Depositions by Oral Examination"],
    ["33", "33", "Interrogatories to Parties"],
    ["34", "34", "Producing Documents, Electronically Stored Information, and Tangible Things"],
    ["36", "36", "Requests for Admission"],
    ["37", "37", "Failure to Make Disclosures or Cooperate in Discovery; Sanctions"],
    ["56", "56", "Summary Judgment"]
  ].map(([key, page, title, label]) => ({
    id: `FRCP-${key}`,
    citation: `Fed. R. Civ. P. ${label || page}`,
    title,
    jurisdiction: "Federal",
    tag: `FRCP Rule ${label || page}`,
    type: "federal",
    source: `${CORNELL}${page}`
  }));

  const GEORGIA = (GaLawLibrary && GaLawLibrary.ENTRIES) || [];

  // Federal rules first (original order), then the Georgia library
  const DEFAULT_STATUTES = [...FEDERAL, ...GEORGIA];

  const GROUP_ORDER = ["section", "rule", "title", "federal", "custom"];
  const GROUP_LABELS = {
    section: "O.C.G.A. sections",
    rule: "Georgia court rules",
    title: "O.C.G.A. titles",
    federal: "Federal rules",
    custom: "Custom"
  };

  function typeOf(entry) {
    return entry.type || "custom";
  }

  function listStatutes(caseData) {
    const custom = (caseData && Array.isArray(caseData.statutes)) ? caseData.statutes : [];
    return [...DEFAULT_STATUTES, ...custom];
  }

  function findStatute(query, caseData) {
    if (!query) return listStatutes(caseData);
    return searchStatutes(query, caseData, { limit: Infinity });
  }

  function normalizeQuery(query) {
    return String(query || "")
      .toLowerCase()
      .replace(/^[#§\s]+/, "")
      .replace(/o\.c\.g\.a\.?/g, "")
      .replace(/§|\bsec(?:tion)?\.?\s/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function words(text) {
    return String(text || "").toLowerCase().split(/[^a-z0-9.\-]+/).filter(Boolean);
  }

  function entryKey(entry) {
    if (entry.section) return entry.section;
    if (entry.rule) return entry.rule;
    if (entry.titleNumber && entry.type === "title") return String(entry.titleNumber);
    return "";
  }

  // Higher score = better match; 0 = no match
  function scoreEntry(entry, q, tokens) {
    const type = typeOf(entry);
    const citation = String(entry.citation || "").toLowerCase();
    const tag = String(entry.tag || "").toLowerCase();
    const title = String(entry.title || "").toLowerCase();
    const aliases = (entry.aliases || []).map(a => a.toLowerCase());
    const key = entryKey(entry);

    // "title 9" / "t 9" style
    const titleMatch = q.match(/^title\s*(\d+)$/);
    if (titleMatch) {
      if (type === "title" && String(entry.titleNumber) === titleMatch[1]) return 1000;
      if (type === "section" && String(entry.titleNumber) === titleMatch[1]) return 300;
      return 0;
    }

    // Number-like queries: "9-11-3", "9-11", "6.4", "rule 6.4"
    const numeric = q.replace(/^(?:rule|r\.?|uscr)\s*/, "");
    if (/^\d[\d.\-]*$/.test(numeric) && key) {
      if (key === numeric) return 1000;
      if (type === "section" && key.startsWith(numeric)) return 800 - Math.min(key.length - numeric.length, 50);
      if (type === "rule" && key.startsWith(numeric) && /^[\d.]+$/.test(numeric)) return 700 - Math.min(key.length - numeric.length, 50);
      if (type === "title" && String(entry.titleNumber).startsWith(numeric) && !/[.\-]/.test(numeric)) return 650;
    }

    if (citation === q || tag === q) return 950;
    if (aliases.includes(q)) return 940;
    if (citation.startsWith(q) || tag.startsWith(q) || aliases.some(a => a.startsWith(q))) return 700;

    if (tag.includes(q) || citation.includes(q) || aliases.some(a => a.includes(q))) return 500;

    // Words in the title: every query word must start a title word (or be inside one)
    const titleWords = words(title);
    const allPrefix = tokens.every(t => titleWords.some(w => w.startsWith(t)));
    if (allPrefix) return 450 + (title.includes(q) ? 50 : 0) - Math.min(titleWords.length, 30) / 10;
    if (tokens.every(t => title.includes(t))) return 300;
    return 0;
  }

  // Ranked search. Returns entries sorted best-first, capped at options.limit (default 40).
  // An empty query returns the first `limit` entries in library order.
  function searchStatutes(query, caseData, options) {
    const limit = options && options.limit != null ? options.limit : 40;
    const all = listStatutes(caseData);
    const q = normalizeQuery(query);
    if (!q) return all.slice(0, limit);
    const tokens = q.split(" ").filter(Boolean);
    const scored = [];
    all.forEach((entry, index) => {
      const score = scoreEntry(entry, q, tokens);
      if (score > 0) scored.push({ entry, score, index });
    });
    scored.sort((a, b) => b.score - a.score || a.index - b.index);
    return scored.slice(0, limit).map(s => s.entry);
  }

  // Groups a ranked list by type; groups are ordered by their best-ranked member
  function groupStatutes(entries) {
    const groups = new Map();
    entries.forEach(entry => {
      const type = GROUP_ORDER.includes(typeOf(entry)) ? typeOf(entry) : "custom";
      if (!groups.has(type)) groups.set(type, []);
      groups.get(type).push(entry);
    });
    return [...groups.entries()].map(([type, items]) => ({ type, label: GROUP_LABELS[type], items }));
  }

  function findByTag(tag, caseData) {
    const t = String(tag || "").trim();
    return listStatutes(caseData).find(s => s.tag === t) || null;
  }

  function addCustomStatute(caseData, statute) {
    if (!caseData) return null;
    if (!Array.isArray(caseData.statutes)) caseData.statutes = [];
    const entry = {
      id: statute.id || `custom-${Date.now()}`,
      citation: String(statute.citation || "").trim(),
      title: String(statute.title || "").trim(),
      jurisdiction: String(statute.jurisdiction || "Custom").trim(),
      tag: String(statute.tag || statute.citation || "").trim()
    };
    if (statute.source) entry.source = String(statute.source).trim();
    if (!entry.citation) return null;
    caseData.statutes.push(entry);
    return entry;
  }

  return {
    DEFAULT_STATUTES,
    GROUP_ORDER,
    GROUP_LABELS,
    listStatutes,
    findStatute,
    searchStatutes,
    groupStatutes,
    findByTag,
    addCustomStatute
  };
});
