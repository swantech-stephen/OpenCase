// Exhibit list check (issue #621): before a hearing or trial, whether each exhibit we plan to use was disclosed
// (initial disclosures, or linked to one of their requests for production) and actually produced, with its Bates
// range, so it isn't kept out for not being produced; and the other way, their listed exhibits we never received.
// Pure logic shared by the browser and the tests; the screen is open-exhibit-list-check.js.
//
//   ExhibitListCheck.ours(caseData)    ->  [{ key, label, trialLabel, title, disclosed: [..], produced: {..}|null, status, flags }]
//   ExhibitListCheck.theirs(caseData)  ->  [{ id, label, description, status: "received" | "missing" | "unknown" }]
//   ExhibitListCheck.check(caseData)   ->  { ours, theirs, gaps, missing, source }
//   ExhibitListCheck.supplementHtml(caseData, keys)  ->  the body of a supplemental disclosure listing those exhibits
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ExhibitListCheck = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (name, file) => { try { return isNode ? require(file) : self[name]; } catch { return null; } };
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const range = (a, b) => (a && b && a !== b ? `${a} – ${b}` : str(a || b));
  const titleOf = ex => str(ex && (ex.userDescription || ex.title || ex.description || ex.name || ex.fileName)).replace(/\s+/g, " ").trim();

  /**
   * The exhibits to check: the trial exhibit list, or with none picked yet the exhibits the chronology and the
   * counts cite. { source: "trial" | "cited", rows: [{ key, ex, index, trialLabel }] }
   */
  function planned(caseData) {
    const T = need("TrialExhibits", "./trial-exhibits");
    const D = need("CaseDocs", "./case-documents");
    const X = need("ProductionExport", "./production-export");
    if (!T || !D || !X) return { source: "trial", rows: [] };
    const trial = T.list(caseData);
    if (trial.length) return { source: "trial", rows: trial.map(t => ({ key: t.key, ex: t.ex, index: t.index, trialLabel: t.label })) };
    const exhibits = D.exhibits(caseData) || [];
    const keys = new Set(T.suggested(caseData));
    return { source: "cited", rows: exhibits.map((ex, index) => ({ ex, index })).filter(r => keys.has(X.keyOf(r.ex))).map(r => ({ key: X.keyOf(r.ex), ex: r.ex, index: r.index, trialLabel: "" })) };
  }

  /** Where an exhibit was disclosed: initial disclosures (when served) and the RFP numbers it's linked to */
  function disclosedIn(caseData, key) {
    const out = [];
    const d = caseData && caseData.disclosures;
    if (d && d.servedAt && d.listed && (d.listed.documents || []).includes(key)) out.push({ kind: "disclosures", text: `Initial disclosures (${str(d.servedAt).slice(0, 10)})` });
    const X = need("ProductionExport", "./production-export");
    let reqs = [];
    try { reqs = X ? X.requests(caseData) : []; } catch { reqs = []; }
    const numbers = reqs.filter(r => (r.exhibits || []).includes(key)).map(r => r.number);
    if (numbers.length) out.push({ kind: "rfp", text: `Response to their RFP ${numbers.join(", ")}` });
    return out;
  }

  /** Our exhibits to use, each with where it was disclosed and produced */
  function ours(caseData) {
    const H = need("ProductionHistory", "./production-history");
    const X = need("ProductionExport", "./production-export");
    const { rows } = planned(caseData);
    const produced = H ? H.produced(caseData) : new Map();
    const productions = new Map((H ? H.list(caseData) : []).map(p => [p.number, p]));
    let changed = [];
    try { changed = H && X ? H.changed(caseData, X.plan(caseData)) : []; } catch { changed = []; }
    const changedBy = new Map(changed.map(c => [c.label, c]));
    return rows.map(r => {
      const label = str(r.ex.id) || `Exhibit ${r.index + 1}`;
      const disclosed = disclosedIn(caseData, r.key);
      const seen = produced.get(r.key);
      const prod = seen ? productions.get(seen.production) : null;
      const p = seen ? {
        production: seen.production, date: str(prod && prod.date).slice(0, 10), bates: range(seen.last.batesStart, seen.last.batesEnd),
        withheld: Boolean(seen.last.withheld), requests: [...seen.requests].sort((a, b) => a - b)
      } : null;
      const flags = [];
      let status;
      if (p && p.withheld) { status = "withheld"; flags.push("Withheld as privileged when produced. Using it now may mean producing it first, and the court may not allow it."); }
      else if (p) status = "ok";
      else if (disclosed.length) { status = "not-produced"; flags.push("Disclosed but never produced. Produce it (a supplemental production) before you rely on it."); }
      else { status = "missing"; flags.push("Neither disclosed nor produced. A court can keep out a document that wasn't disclosed or produced in discovery unless the failure was justified or harmless."); }
      const c = changedBy.get(label);
      if (c && status === "ok") flags.push(`Changed since Production ${c.production}: ${c.what}. Produce the current version so the copies match.`);
      return { key: r.key, label, trialLabel: r.trialLabel, title: titleOf(r.ex), disclosed, produced: p, status, flags, changed: Boolean(c) };
    });
  }

  /** Their listed exhibits: received in their productions, missing, or unknown (not matched to a document we have) */
  function theirs(caseData) {
    const O = need("ExhibitObjections", "./exhibit-objections");
    const list = Array.isArray(caseData && caseData.theirExhibits) ? caseData.theirExhibits : [];
    return list.map(row => {
      let got = null;
      try { got = O ? O.produced(caseData, row) : null; } catch { got = null; }
      const status = got === true ? "received" : got === false ? "missing" : row.key ? "unknown" : "unmatched";
      return { id: str(row.id), label: str(row.label), description: str(row.description), key: str(row.key), status };
    });
  }

  function check(caseData) {
    const p = planned(caseData);
    const o = ours(caseData);
    const t = theirs(caseData);
    return {
      source: p.source, ours: o, theirs: t,
      gaps: o.filter(x => x.status !== "ok" || x.changed),
      missing: t.filter(x => x.status === "missing")
    };
  }

  /** One line per problem, for the trial notebook's gaps and the court day kit */
  function lines(caseData) {
    const c = check(caseData);
    return [
      ...c.gaps.map(x => `${x.trialLabel || x.label}${x.title ? ` (${x.title.slice(0, 60)})` : ""}: ${x.status === "ok" ? "changed since it was produced" : x.status === "withheld" ? "withheld as privileged" : x.status === "not-produced" ? "disclosed but not produced" : "not disclosed or produced"}`),
      ...c.missing.map(x => `Their ${x.label || "exhibit"}${x.description ? ` (${x.description.slice(0, 60)})` : ""}: never received in their productions`)
    ];
  }

  /**
   * The body of a supplemental disclosure and production listing the given exhibits (or every gap), in the
   * case's own words. HTML; the browser wraps it in the court document chrome.
   */
  function supplementHtml(caseData, keys) {
    const X = need("ProductionExport", "./production-export");
    const S = need("PartySide", "./party-side");
    const wanted = Array.isArray(keys) && keys.length ? new Set(keys) : null;
    const rows = ours(caseData).filter(x => (wanted ? wanted.has(x.key) : x.status !== "ok" || x.changed));
    const plan = new Map((X ? X.plan(caseData) : []).map(e => [X.keyOf(e.ex), e]));
    const party = S && S.ourSide(caseData && caseData.partyRole) === S.DEFENDANT ? "Defendant" : "Plaintiff";
    const items = rows.map((x, i) => {
      const e = plan.get(x.key) || {};
      const bates = range(e.batesStart, e.batesEnd);
      return `<li><strong>${esc(x.label)}</strong>${x.title ? `: ${esc(x.title)}` : ""}${bates ? ` (${esc(bates)})` : ""}.</li>`;
    }).join("");
    return `<p>${esc(party)} supplements ${esc(party)}'s disclosures and responses to discovery with the following documents, which are produced with this supplement:</p>
      <ol>${items || "<li>[List the documents.]</li>"}</ol>
      <p>${esc(party)} reserves the right to further supplement these disclosures and responses as discovery continues.</p>`;
  }

  return { planned, disclosedIn, ours, theirs, check, lines, supplementHtml };
});
