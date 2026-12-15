// Production history (issue #114): what each production held, so later ones can be supplemental (only what hasn't
// been produced yet) and so changes to produced exhibits are caught. Pure logic shared by the browser and the tests.
//
//   ProductionHistory.record(caseData, { date, format, forRequests, servedTo, entries, index })  ->  the production
//   ProductionHistory.list(caseData)                    ->  productions, oldest first
//   ProductionHistory.supplemental(caseData, entries, forRequests)  ->  { keep, dropped }
//   ProductionHistory.changed(caseData, entries)        ->  [{ label, was, now, production }]
//
// `entries` are ProductionExport.plan() entries, with `requests` (the RFP numbers each answers) when produced for
// requests and `withheld` when withheld as privileged.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ProductionHistory = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const isNode = typeof module === "object" && module.exports;
  const exportApi = () => (isNode ? require("./production-export") : self.ProductionExport);
  // The exhibit's lasting key (given on first use), the same one the production's request links use
  const keyOf = ex => (ex && typeof ex === "object" ? str(exportApi().keyOf(ex)) : "");

  /** What identifies an exhibit as produced: its pages, its Bates range and its original files */
  function fingerprint(entry) {
    return [(entry.pages || []).length, str(entry.batesStart), str(entry.batesEnd),
      (entry.originals || []).map(o => str(o.sha256 || o.id)).join(",")].join("|");
  }

  const range = (a, b) => (a && b && a !== b ? `${a} – ${b}` : str(a || b));

  function list(caseData) {
    return Array.isArray(caseData && caseData.productions) ? caseData.productions : [];
  }

  // "DEF 9" before "DEF 10": Bates numbers compare by their numbers, not letter by letter
  const natural = (a, b) => str(a).localeCompare(str(b), "en", { numeric: true, sensitivity: "base" });

  function record(caseData, { date, format, forRequests = false, servedTo = "", entries = [], index = "" } = {}) {
    if (!Array.isArray(caseData.productions)) caseData.productions = [];
    const number = caseData.productions.reduce((n, p) => Math.max(n, Number(p.number) || 0), 0) + 1;
    const exhibits = entries.map(e => ({
      key: keyOf(e.ex), label: str(e.label), batesStart: str(e.batesStart), batesEnd: str(e.batesEnd),
      pages: (e.pages || []).length, requests: (e.requests || []).slice(), withheld: Boolean(e.withheld), fingerprint: fingerprint(e)
    }));
    const starts = exhibits.map(e => e.batesStart).filter(Boolean);
    const ends = exhibits.map(e => e.batesEnd || e.batesStart).filter(Boolean);
    const production = {
      number, date: str(date), format: str(format), forRequests: Boolean(forRequests), servedTo: str(servedTo),
      batesStart: starts.length ? starts.slice().sort(natural)[0] : "", batesEnd: ends.length ? ends.slice().sort(natural).pop() : "",
      exhibits, index: str(index)
    };
    caseData.productions.push(production);
    return production;
  }

  /** The latest production of each exhibit, and every request number each was produced for */
  function produced(caseData) {
    const byKey = new Map();
    list(caseData).forEach(p => (p.exhibits || []).forEach(e => {
      const seen = byKey.get(e.key) || { requests: new Set(), last: null, production: 0 };
      (e.requests || []).forEach(n => seen.requests.add(Number(n)));
      seen.last = e;
      seen.production = p.number;
      byKey.set(e.key, seen);
    }));
    return byKey;
  }

  /**
   * A supplemental production: leaves out what was already produced. For requests, an exhibit is left out of a
   * request it was already produced for (but still goes to a new request it answers); otherwise an exhibit
   * produced before is left out. Returns { keep, dropped } (entries; `requests` trimmed on the kept ones).
   */
  function supplemental(caseData, entries, forRequests) {
    const before = produced(caseData);
    const keep = [], dropped = [];
    entries.forEach(e => {
      const seen = before.get(keyOf(e.ex));
      if (!seen) return keep.push(e);
      if (!forRequests) return dropped.push(e);
      const left = (e.requests || []).filter(n => !seen.requests.has(Number(n)));
      if (!left.length) return dropped.push(e);
      e.requests = left;
      keep.push(e);
    });
    return { keep, dropped };
  }

  /** Exhibits produced before whose pages, Bates numbers or originals have changed since */
  function changed(caseData, entries) {
    const before = produced(caseData);
    const out = [];
    entries.forEach(e => {
      const seen = before.get(keyOf(e.ex));
      if (!seen || seen.last.fingerprint === fingerprint(e)) return;
      const was = seen.last;
      const what = [];
      if (was.pages !== (e.pages || []).length) what.push(`${was.pages} page${was.pages === 1 ? "" : "s"} then, ${(e.pages || []).length} now`);
      if (range(was.batesStart, was.batesEnd) !== range(e.batesStart, e.batesEnd)) what.push(`Bates ${range(was.batesStart, was.batesEnd) || "none"} then, ${range(e.batesStart, e.batesEnd) || "none"} now`);
      if (!what.length) what.push("its original files changed");
      out.push({ label: str(e.label), production: seen.production, was: range(was.batesStart, was.batesEnd), now: range(e.batesStart, e.batesEnd), what: what.join("; ") });
    });
    return out;
  }

  /** One line for a production: "Production 2 · 2026-07-06 · originals · PLTF-000001 – PLTF-000040 · 12 exhibits" */
  function describe(p) {
    const reqs = [...new Set((p.exhibits || []).flatMap(e => e.requests || []))].sort((a, b) => a - b);
    const withheld = (p.exhibits || []).filter(e => e.withheld).length;
    return [
      `Production ${p.number}`, str(p.date).slice(0, 10), p.format, range(p.batesStart, p.batesEnd),
      `${(p.exhibits || []).length} exhibit${(p.exhibits || []).length === 1 ? "" : "s"}`,
      reqs.length ? `RFP ${reqs.join(", ")}` : "", withheld ? `${withheld} withheld` : "", p.servedTo ? `to ${p.servedTo}` : ""
    ].filter(Boolean).join(" · ");
  }

  return { fingerprint, list, record, produced, supplemental, changed, describe };
});
