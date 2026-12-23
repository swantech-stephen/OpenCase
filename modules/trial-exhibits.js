// Trial exhibits (issue #129): the exhibits picked for trial, numbered P-1, P-2 … (D-1 … for the defense) apart from
// the working exhibit numbers. Pure logic shared by the browser and the tests.
//
//   TrialExhibits.list(caseData)            ->  [{ number, label, key, ex, index }] in trial order
//   TrialExhibits.set(caseData, keys)       ->  numbers the exhibits with those keys, in that order
//   TrialExhibits.suggested(caseData)       ->  keys of exhibits cited in the chronology and the counts
//   TrialExhibits.labelOf(caseData, ex)     ->  "P-3", or "" when not a trial exhibit
//   TrialExhibits.listHtml(caseData, opts)  ->  the trial exhibit list as an HTML table
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TrialExhibits = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const exportApi = () => (isNode ? require("./production-export") : self.ProductionExport);
  const ref = () => (isNode ? require("./exhibit-ref") : self.ExhibitRef);
  const str = v => (v == null ? "" : String(v));
  // The day in court is the day where the person is, not the UTC day the log's timestamp falls on
  const localDay = at => { const D = typeof module === "object" && module.exports ? require("./date-input") : (typeof self !== "undefined" ? self : globalThis).DateInput; return D ? D.localDay(at) : str(at).slice(0, 10); };
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  /** "P-" for the plaintiff's (or petitioner's) exhibits, "D-" for the defendant's */
  function prefix(caseData) {
    return /^DEF|^RESP/i.test(str(caseData && caseData.partyRole)) ? "D-" : "P-";
  }

  function list(caseData) {
    const exhibits = docs().exhibits(caseData) || [];
    const byKey = new Map(exhibits.map((ex, index) => [exportApi().keyOf(ex), { ex, index }]));
    const keys = Array.isArray(caseData && caseData.trialExhibits) ? caseData.trialExhibits : [];
    const out = [];
    keys.forEach(key => {
      const hit = byKey.get(key);
      if (!hit) return; // an exhibit since deleted drops out, and the rest close up
      const number = out.length + 1;
      out.push({ number, label: `${prefix(caseData)}${number}`, key, ex: hit.ex, index: hit.index });
    });
    return out;
  }

  function set(caseData, keys) {
    caseData.trialExhibits = [...new Set((Array.isArray(keys) ? keys : []).map(str).filter(Boolean))];
    return list(caseData);
  }

  function labelOf(caseData, ex) {
    if (!ex) return "";
    const key = exportApi().keyOf(ex);
    const hit = list(caseData).find(t => t.key === key);
    return hit ? hit.label : "";
  }

  /** Exhibits a #[…] tag points at in the chronology or the counts, in exhibit order */
  function suggested(caseData) {
    const exhibits = docs().exhibits(caseData) || [];
    const cited = new Set();
    const scan = item => {
      const text = JSON.stringify(item || {});
      for (const m of text.matchAll(/#\[([^\]]+)\]/g)) {
        const hit = ref().resolve(caseData, m[1]);
        if (hit && hit.kind === "exhibit") cited.add(hit.index);
      }
    };
    (caseData.timeline || []).forEach(scan);
    (caseData.counts || []).forEach(scan);
    return [...cited].sort((a, b) => a - b).filter(i => exhibits[i]).map(i => exportApi().keyOf(exhibits[i]));
  }

  /** The trial exhibit list: number, working exhibit, description, Bates range, and blank columns to fill in at trial */
  function listHtml(caseData, { title = "" } = {}) {
    const plan = new Map(exportApi().plan(caseData).map(e => [exportApi().keyOf(e.ex), e]));
    const rows = list(caseData).map(t => {
      const p = plan.get(t.key) || {};
      const bates = p.batesEnd && p.batesEnd !== p.batesStart ? `${p.batesStart} – ${p.batesEnd}` : str(p.batesStart);
      const description = str(t.ex.userDescription || t.ex.description || exportApi().sourceOf(t.ex));
      const st = statusOf(caseData, t.key);
      const admitted = st.admitted || (st.excluded ? `Excluded ${st.excluded}` : st.withdrawn ? `Withdrawn ${st.withdrawn}` : "");
      return `<tr><td style="font-weight: bold;">${esc(t.label)}</td><td>${esc(t.ex.id)}</td><td>${esc(description)}</td><td>${esc(bates)}</td><td>${esc(st.offered)}</td><td>${esc(st.objected)}</td><td>${esc(admitted)}</td></tr>`;
    }).join("");
    const cell = "border: 1px solid #000; padding: 4pt 6pt; vertical-align: top; text-align: left;";
    return `${title ? `<div style="text-align: center; font-weight: bold; margin: 12pt 0;">${esc(title)}</div>` : ""}
      <table data-trial-exhibit-list style="width: 100%; border-collapse: collapse; font-size: 10pt; line-height: 1.3;">
        <thead><tr>${["No.", "Exhibit", "Description", "Bates", "Offered", "Objection", "Admitted"].map((h, i) => `<th style="${cell} width: ${[8, 10, 40, 18, 8, 8, 8][i]}%;">${h}</th>`).join("")}</tr></thead>
        <tbody>${rows.replace(/<td>/g, `<td style="${cell}">`).replace(/<td style="font-weight: bold;">/g, `<td style="${cell} font-weight: bold;">`)}</tbody>
      </table>`;
  }

  /** The latest date of each courtroom event for one exhibit, from caseData.trialLog ("" when never) */
  function statusOf(caseData, key) {
    const out = { offered: "", objected: "", admitted: "", excluded: "", withdrawn: "" };
    (Array.isArray(caseData && caseData.trialLog) ? caseData.trialLog : []).forEach(e => { if (e && e.key === key && e.status in out) out[e.status] = localDay(e.at); });
    return out;
  }

  /** A file name for a trial exhibit: "P-3 - medical.pdf" */
  function fileName(label, original) {
    const clean = str(original).replace(/[\\/:*?"<>|]+/g, "_").trim() || "exhibit.pdf";
    return `${label} - ${clean}`;
  }

  return { prefix, list, set, labelOf, suggested, listHtml, fileName, statusOf };
});
