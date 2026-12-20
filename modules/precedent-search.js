// Pure logic for case-law search through CourtListener (Free Law Project). No DOM and no network here:
// the server does the fetch, this module builds the request URL and normalizes the response.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PrecedentSearch = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const SITE = "https://www.courtlistener.com";
  const SEARCH_URL = SITE + "/api/rest/v4/search/";

  // Court filter presets (CourtListener court ids, space separated in the API)
  const COURT_GROUPS = {
    georgia: { label: "Georgia state and federal (GA courts, 11th Cir., Ga. district courts)", courts: ["ga", "gactapp", "ca11", "gand", "gamd", "gasd"] },
    "georgia-state": { label: "Georgia state courts (Supreme Court, Court of Appeals)", courts: ["ga", "gactapp"] },
    "11th": { label: "11th Circuit and Georgia federal district courts", courts: ["ca11", "gand", "gamd", "gasd"] },
    all: { label: "All courts", courts: [] }
  };

  /** The default court group for a case. Everything in SuperSuit is Georgia today. */
  function defaultCourtGroup() { return "georgia"; }

  function cleanDate(value) {
    const s = String(value || "").trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
  }

  /**
   * @param {{query: string, court?: string, filedAfter?: string, filedBefore?: string}} opts
   * @returns {{ok: boolean, error?: string, url?: string, params?: object}}
   */
  function buildSearchRequest(opts) {
    const o = opts || {};
    const query = String(o.query || "").trim().slice(0, 500);
    if (!query) return { ok: false, error: "Enter something to search for." };
    const group = o.court === undefined || o.court === "" ? defaultCourtGroup() : String(o.court);
    let courts;
    if (COURT_GROUPS[group]) courts = COURT_GROUPS[group].courts;
    else if (/^[a-z0-9 ]{1,200}$/.test(group)) courts = group.split(/\s+/).filter(Boolean); // explicit ids
    else return { ok: false, error: "Unknown court filter." };

    const after = cleanDate(o.filedAfter);
    const before = cleanDate(o.filedBefore);
    if (o.filedAfter && !after) return { ok: false, error: "The start date must look like 2020-01-31." };
    if (o.filedBefore && !before) return { ok: false, error: "The end date must look like 2020-01-31." };
    if (after && before && after > before) return { ok: false, error: "The start date is after the end date." };

    const params = new URLSearchParams();
    params.set("q", query);
    params.set("type", "o");
    params.set("order_by", "score desc");
    if (courts.length) params.set("court", courts.join(" "));
    if (after) params.set("filed_after", after);
    if (before) params.set("filed_before", before);
    return { ok: true, url: SEARCH_URL + "?" + params.toString(), params: { query, court: group, filedAfter: after, filedBefore: before } };
  }

  function stripTags(html) {
    return String(html == null ? "" : html)
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
      .replace(/\s+/g, " ").trim();
  }

  function absoluteUrl(path) {
    const p = String(path || "");
    if (!p) return "";
    if (/^https:\/\/www\.courtlistener\.com\//.test(p)) return p;
    return p.startsWith("/") ? SITE + p : "";
  }

  /** Reduces one API result to the fields SuperSuit shows and stores. Only what the API returned. */
  function normalizeResult(r) {
    if (!r || typeof r !== "object") return null;
    const caseName = stripTags(r.caseName || r.caseNameFull);
    const url = absoluteUrl(r.absolute_url);
    if (!caseName || !url) return null;
    const citations = (Array.isArray(r.citation) ? r.citation : (r.citation ? [r.citation] : []))
      .map(c => stripTags(c)).filter(Boolean);
    const firstOpinion = Array.isArray(r.opinions) && r.opinions[0] ? r.opinions[0] : {};
    return {
      id: String(r.cluster_id != null ? r.cluster_id : url),
      caseName,
      court: stripTags(r.court || r.court_citation_string || r.court_id),
      courtId: String(r.court_id || ""),
      dateFiled: String(r.dateFiled || "").slice(0, 10),
      citations,
      docketNumber: stripTags(r.docketNumber),
      snippet: stripTags(firstOpinion.snippet || r.snippet).slice(0, 600),
      url
    };
  }

  function normalizeResponse(body) {
    const b = body && typeof body === "object" ? body : {};
    const results = (Array.isArray(b.results) ? b.results : []).map(normalizeResult).filter(Boolean);
    return { count: Number.isFinite(b.count) ? b.count : results.length, hasMore: !!b.next, results };
  }

  /** Short citation text for a precedent: "Name, 123 Ga. 456 (2001)". Built only from stored fields. */
  function citationText(p) {
    if (!p) return "";
    const year = /^\d{4}/.test(p.dateFiled || "") ? p.dateFiled.slice(0, 4) : "";
    const cite = (p.citations || [])[0] || p.docketNumber || "";
    const court = (p.citations || []).length ? "" : (p.court || "");
    const paren = [court, year].filter(Boolean).join(" ");
    return [p.caseName, cite].filter(Boolean).join(", ") + (paren ? ` (${paren})` : "");
  }

  /** Cleans saved precedents loaded from a case file. */
  function normalizeSaved(list) {
    const seen = new Set();
    const out = [];
    (Array.isArray(list) ? list : []).forEach(p => {
      if (!p || typeof p !== "object" || !p.caseName || !p.url || seen.has(p.id || p.url)) return;
      seen.add(p.id || p.url);
      out.push({
        id: String(p.id || p.url),
        caseName: String(p.caseName), court: String(p.court || ""), courtId: String(p.courtId || ""),
        dateFiled: String(p.dateFiled || ""), citations: Array.isArray(p.citations) ? p.citations.map(String) : [],
        docketNumber: String(p.docketNumber || ""), snippet: String(p.snippet || ""), url: String(p.url),
        savedAt: String(p.savedAt || "")
      });
    });
    return out;
  }

  return { SITE, SEARCH_URL, COURT_GROUPS, defaultCourtGroup, buildSearchRequest, normalizeResult, normalizeResponse, citationText, normalizeSaved };
});
