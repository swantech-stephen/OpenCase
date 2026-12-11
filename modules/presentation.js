// Presentation mode (issue #220): calling up a trial exhibit page by number ("P-14, page 3"), the screen state sent
// to the audience window, and the courtroom log of exhibits offered, objected to and admitted. Pure logic shared by
// the browser and the tests.
//
//   Presentation.parseCall(caseData, "P-14, page 3")  ->  { index, page, label } or null
//   Presentation.rect(a, b)                            ->  a 0–1 rectangle from two corner points
//   Presentation.STATUSES                              ->  the log's statuses, in courtroom order
//   Presentation.record(caseData, key, status, opts)   ->  adds to caseData.trialLog; returns the entry
//   Presentation.statusOf(caseData, key)               ->  { offered, objected, admitted, excluded, withdrawn } dates
//   Presentation.outlineItems(sections)                ->  the witness outline as checklist lines
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Presentation = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const trial = () => (isNode ? require("./trial-exhibits") : self.TrialExhibits);
  const str = v => (v == null ? "" : String(v));
  const STATUSES = ["offered", "objected", "admitted", "excluded", "withdrawn"];

  /**
   * "P-14, page 3", "p14 pg 3", "D-2", "14 3", "Exhibit 5 page 2", "Ex. 5, p. 2". A bare number is a trial number when
   * the case has trial exhibits, otherwise the working exhibit number. Page numbers count from 1; the result's page from 0.
   */
  function parseCall(caseData, text) {
    const t = str(text).trim();
    if (!t) return null;
    const exhibits = docs().exhibits(caseData) || [];
    const trialList = trial().list(caseData);
    const pageM = /^(.*?)(?:\s*,\s*|\s+)(?:page|pg\.?|p\.?)\s*(\d+)\s*$/i.exec(t) || /^(.*?)\s*,\s*(\d+)\s*$/.exec(t) || /^((?:[PD]\s*-?\s*)?\d+)\s+(\d+)\s*$/i.exec(t);
    const head = pageM ? pageM[1] : t;
    const page = pageM ? Math.max(0, Number(pageM[2]) - 1) : 0;
    let hit = null;
    let m;
    if ((m = /^\s*([PD])\s*-?\s*(\d+)\s*$/i.exec(head))) {
      hit = trialList.find(x => x.number === Number(m[2]));
    } else if ((m = /^\s*(?:exhibit|ex\.?)\s*([A-Z]{1,2}|\d+)\s*$/i.exec(head))) {
      const id = `Exhibit ${m[1].toUpperCase()}`;
      const index = exhibits.findIndex(ex => str(ex.id).toLowerCase() === id.toLowerCase());
      if (index >= 0) hit = { index, ex: exhibits[index], label: trial().labelOf(caseData, exhibits[index]) || exhibits[index].id };
    } else if ((m = /^\s*(\d+)\s*$/.exec(head))) {
      const n = Number(m[1]);
      hit = trialList.length ? trialList.find(x => x.number === n) : (exhibits[n - 1] ? { index: n - 1, ex: exhibits[n - 1], label: exhibits[n - 1].id } : null);
    }
    if (!hit) return null;
    const pages = Array.isArray(hit.ex.pages) ? hit.ex.pages.length : 0;
    return { index: hit.index, page: Math.min(page, Math.max(0, pages - 1)), label: hit.label || hit.ex.id, pages };
  }

  /** A rectangle in 0–1 page coordinates from two points, clamped to the page; null when too small to mean anything */
  function rect(a, b) {
    const c = v => Math.min(1, Math.max(0, Number(v) || 0));
    const x = Math.min(c(a.x), c(b.x)), y = Math.min(c(a.y), c(b.y));
    const w = Math.abs(c(a.x) - c(b.x)), h = Math.abs(c(a.y) - c(b.y));
    return w < 0.01 || h < 0.01 ? null : { x, y, w, h };
  }

  function record(caseData, key, status, { now = new Date(), note = "", label = "" } = {}) {
    if (!STATUSES.includes(status) || !key) return null;
    if (!Array.isArray(caseData.trialLog)) caseData.trialLog = [];
    const entry = { key: str(key), label: str(label), status, at: new Date(now).toISOString(), ...(note ? { note: str(note).slice(0, 500) } : {}) };
    caseData.trialLog.push(entry);
    return entry;
  }

  /** The latest date of each status for one exhibit ("" when never), e.g. for the trial exhibit list's columns */
  function statusOf(caseData, key) {
    return trial().statusOf(caseData, key);
  }

  /** Depositions.outlineSections(...) as checklist lines: [{ id, section, text }] */
  function outlineItems(s) {
    if (!s) return [];
    const out = [];
    const add = (section, text) => out.push({ id: `${section}:${out.length}`, section, text: str(text) });
    (s.facts || []).forEach(f => add("Facts to pin down", `${f.status ? `[${f.status}] ` : ""}${f.text || f.event || f.title || ""}${f.number ? ` (chronology ${f.number})` : ""}`));
    (s.exhibits || []).forEach(e => add("Exhibits to show", typeof e === "string" ? e : `${e.label || e.id || ""}${(e.pages || []).length ? `, page${e.pages.length > 1 ? "s" : ""} ${e.pages.join(", ")}` : ""}`));
    (s.discovery || []).forEach(d => add("Their discovery answers", typeof d === "string" ? d : `${d.label || d.cite || ""}${d.text ? `: ${d.text}` : ""}`));
    (s.testimony || []).forEach(t => add("Earlier testimony", t.own ? `${t.cite}${t.date ? ` (${t.date})` : ""}` : `${t.cite}: ${t.text || ""}`));
    return out.filter(i => i.text.trim());
  }

  return { STATUSES, parseCall, rect, record, statusOf, outlineItems };
});
