// Judge research (issue #224): how the case's judge has ruled on a kind of motion (opinions from CourtListener,
// with the outcome read from the opinion's text where it says), and the judge's standing orders and courtroom rules
// kept with the case. No DOM and no network: the server fetches, this builds the request and reads the answer.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./precedent-search"));
  else root.JudgeResearch = factory(root.PrecedentSearch);
})(typeof self !== "undefined" ? self : this, function (PrecedentSearch) {
  const str = v => String(v == null ? "" : v).trim();
  const SEARCH_URL = "https://www.courtlistener.com/api/rest/v4/search/";

  // Motion types and the words an opinion about one uses
  const MOTIONS = {
    "summary-judgment": { label: "Summary judgment", q: '"summary judgment"' },
    dismiss: { label: "Motion to dismiss", q: '"motion to dismiss"' },
    compel: { label: "Motion to compel discovery", q: '"motion to compel"' },
    sanctions: { label: "Sanctions", q: 'sanctions' },
    "protective-order": { label: "Protective order", q: '"protective order"' },
    default: { label: "Default judgment", q: '"default judgment"' },
    continuance: { label: "Continuance", q: 'continuance' },
    "new-trial": { label: "New trial", q: '"new trial"' },
    any: { label: "Any ruling", q: "" }
  };

  /** The judge's surname-bearing name without "Hon." or "Judge", for searching. */
  function judgeName(value) {
    return str(value).replace(/,?\s+(j|c\.?\s*j|jr)\.?\s*$/i, "").replace(/\b(the\s+)?(hon(ou?rable)?|judge|justice|magistrate|chief|senior)\b\.?/gi, " ").replace(/[,]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function judgeOf(caseData) { return str(caseData && caseData.caseInfo && caseData.caseInfo.judge); }

  /** CourtListener opinion search by judge and motion type. Returns { ok, url } or { ok: false, error }. */
  function searchRequest({ judge, motion = "any", court = "", words = "" } = {}) {
    const name = judgeName(judge).replace(/"/g, "").slice(0, 120);
    if (!name) return { ok: false, error: "Enter the judge's name (Case details → Presiding judge)." };
    const m = MOTIONS[motion] || MOTIONS.any;
    const q = [m.q, str(words).replace(/[^\w\s"'-]/g, " ").slice(0, 200)].filter(Boolean).join(" ").trim();
    const p = new URLSearchParams({ type: "o", judge: name, order_by: "dateFiled desc" });
    if (q) p.set("q", q);
    if (/^[a-z0-9 ]{1,200}$/.test(str(court))) p.set("court", str(court));
    return { ok: true, url: `${SEARCH_URL}?${p}` };
  }

  /** What the opinion did with the motion, from its text: granted, denied, mixed, or "" when it doesn't say. */
  function outcomeOf(text) {
    const t = str(text).toLowerCase();
    if (!t) return "";
    if (/granted in part[\s,]+(and\s+)?denied in part|denied in part[\s,]+(and\s+)?granted in part|affirmed in part|reversed in part/.test(t)) return "mixed";
    const g = /\b(is|are|was|be|hereby|motion|court)\s+(hereby\s+)?granted\b|\bgrant(s|ed)? (the|defendant'?s?|plaintiff'?s?) motion\b|\baffirmed\b/.test(t);
    const d = /\b(is|are|was|be|hereby|motion|court)\s+(hereby\s+)?denied\b|\bden(y|ies|ied) (the|defendant'?s?|plaintiff'?s?) motion\b|\breversed\b/.test(t);
    if (g && d) return "mixed";
    return g ? "granted" : d ? "denied" : "";
  }

  function normalizeResults(json, motion = "any") {
    const n = PrecedentSearch.normalizeResponse(json);
    return { count: n.count, hasMore: n.hasMore, results: n.results.slice(0, 20).map(r => ({ ...r, motion, outcome: outcomeOf(r.snippet), citation: PrecedentSearch.citationText(r) })) };
  }

  function tally(rulings) {
    const t = { granted: 0, denied: 0, mixed: 0, unknown: 0 };
    (rulings || []).forEach(r => { t[r.outcome && t[r.outcome] !== undefined ? r.outcome : "unknown"]++; });
    return t;
  }

  // --- Kept with the case: caseData.judgeResearch = { judge, rulings: [...], orders: [{id, title, url, exhibit, notes}], notes } ---
  function stateOf(caseData) {
    if (!caseData.judgeResearch || typeof caseData.judgeResearch !== "object") caseData.judgeResearch = {};
    const s = caseData.judgeResearch; // cleaned in place, so a reference held by the dialog stays live
    s.judge = str(s.judge);
    s.notes = str(s.notes);
    s.rulings = (Array.isArray(s.rulings) ? s.rulings : []).filter(r => r && r.url && r.caseName);
    s.orders = (Array.isArray(s.orders) ? s.orders : []).filter(o => o && (o.title || o.url || o.exhibit));
    return s;
  }
  function saveRuling(caseData, r, at = new Date().toISOString()) {
    const s = stateOf(caseData);
    if (!r || !r.url || s.rulings.some(x => x.url === r.url)) return false;
    s.rulings.unshift({ id: str(r.id || r.url), caseName: str(r.caseName), court: str(r.court), dateFiled: str(r.dateFiled), citations: r.citations || [], citation: str(r.citation), snippet: str(r.snippet).slice(0, 600), url: str(r.url), motion: str(r.motion || "any"), outcome: str(r.outcome), judge: str(r.judge), savedAt: at });
    return true;
  }
  function removeRuling(caseData, url) {
    const s = stateOf(caseData);
    const before = s.rulings.length;
    s.rulings = s.rulings.filter(r => r.url !== url);
    return s.rulings.length !== before;
  }
  function addOrder(caseData, { title = "", url = "", exhibit = "", notes = "" } = {}, id = "o" + Date.now().toString(36)) {
    const s = stateOf(caseData);
    if (!str(title) && !str(url) && !str(exhibit)) return null;
    const o = { id, title: str(title) || str(exhibit) || str(url), url: /^https?:\/\//i.test(str(url)) ? str(url) : "", exhibit: str(exhibit), notes: str(notes) };
    s.orders.push(o);
    return o;
  }
  function removeOrder(caseData, id) {
    const s = stateOf(caseData);
    s.orders = s.orders.filter(o => o.id !== id);
  }

  /** Where to look for standing orders: court websites rarely have an API, so these are searches to open. */
  function orderSources(caseData) {
    const name = judgeName(judgeOf(caseData));
    if (!name) return [];
    const info = (caseData && caseData.caseInfo) || {};
    const where = [str(info.county) && `${str(info.county)} County`, str(info.courtType)].filter(Boolean).join(" ");
    const g = q => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
    return [
      { label: "Standing orders", url: g(`"Judge ${name}" standing order ${where}`.trim()) },
      { label: "Courtroom procedures and practices", url: g(`"Judge ${name}" courtroom procedures OR "case management" OR "judicial preferences" ${where}`.trim()) },
      { label: "Opinions on CourtListener", url: `https://www.courtlistener.com/?type=o&judge=${encodeURIComponent(name)}&order_by=dateFiled+desc` }
    ];
  }

  /** The saved research as text, for the AI or a summary; every ruling with its citation and link. */
  function researchText(caseData, { motion = "" } = {}) {
    const s = stateOf(caseData);
    const rulings = s.rulings.filter(r => !motion || motion === "any" || r.motion === motion);
    const lines = [`JUDGE: ${s.judge || judgeOf(caseData) || "(not set)"}`];
    if (s.notes) lines.push(`COURTROOM RULES AND NOTES:\n${s.notes}`);
    if (s.orders.length) lines.push("STANDING ORDERS:\n" + s.orders.map(o => `- ${o.title}${o.exhibit ? ` (${o.exhibit})` : ""}${o.notes ? `: ${o.notes}` : ""}${o.url ? ` ${o.url}` : ""}`).join("\n"));
    if (rulings.length) lines.push("PAST RULINGS:\n" + rulings.map((r, i) => `[${i + 1}] ${r.citation || r.caseName} — ${(MOTIONS[r.motion] || MOTIONS.any).label}; outcome: ${r.outcome || "not stated in the excerpt"}. ${r.snippet} ${r.url}`).join("\n"));
    return lines.join("\n\n");
  }

  const SUMMARY_SCHEMA = { type: "json_schema", json_schema: { name: "judge_summary", strict: true, schema: { type: "object", additionalProperties: false, properties: { summary: { type: "string" }, points: { type: "array", items: { type: "object", additionalProperties: false, properties: { point: { type: "string" }, cites: { type: "array", items: { type: "integer" } } }, required: ["point", "cites"] } } }, required: ["summary", "points"] } } };

  function summaryMessages(caseData, motion = "any") {
    const m = (MOTIONS[motion] || MOTIONS.any).label;
    return [
      { role: "system", content: "You help a person, often without a lawyer, understand how their judge handles motions. Use only the rulings and notes given. Every point must cite the numbered rulings it rests on; do not invent cases, outcomes or numbers. Say plainly when the rulings are too few or the excerpts do not show the outcome. Plain English, no legal advice." },
      { role: "user", content: `How has this judge ruled on: ${m}? Also note anything in the standing orders or courtroom notes a person filing this should follow.\n\n${researchText(caseData, { motion })}` }
    ];
  }
  function cleanSummary(json, caseData, motion = "any") {
    const s = stateOf(caseData);
    const rulings = s.rulings.filter(r => !motion || motion === "any" || r.motion === motion);
    const points = (Array.isArray(json && json.points) ? json.points : []).map(p => ({ point: str(p && p.point), cites: (Array.isArray(p && p.cites) ? p.cites : []).map(Number).filter(n => n >= 1 && n <= rulings.length) })).filter(p => p.point);
    return { summary: str(json && json.summary), points, rulings };
  }

  return { MOTIONS, judgeName, judgeOf, searchRequest, outcomeOf, normalizeResults, tally, stateOf, saveRuling, removeRuling, addOrder, removeOrder, orderSources, researchText, SUMMARY_SCHEMA, summaryMessages, cleanSummary };
});
