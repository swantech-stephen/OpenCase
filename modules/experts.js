// Expert witnesses (issue #318): a record for each expert (side, field, CV, report, opinions, what they relied on,
// fees), the disclosure dates the court set, what's missing, opinions linked to claim elements on the case board, and
// prep cards for the other side's experts. Pure logic with no DOM; the window is open-experts.js.
//
// Stored on the case as caseData.experts: [{ id "X1", personId, side "ours"|"theirs", field, cv, report (exhibit uids),
//   reportOn, disclosedOn, opinions: [{ id, text, elements: [board element ids] }], reliedOn: [text], feeRate, feeNotes }]
// and caseData.expertDeadlines: { ours, theirs, rebuttal, source } (the dates from the scheduling order).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Experts = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const people = () => (isNode ? require("./people") : self.People);
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const board = () => (isNode ? require("./case-board") : self.CaseBoard);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const iso = v => (isNode ? require("./date-input") : self.DateInput).iso(v);   // 3/3/2026, March 3, 2026…
  const lines = v => (Array.isArray(v) ? v : str(v).split(/\n+/)).map(t => str(t).replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim()).filter(Boolean);

  const list = caseData => (Array.isArray(caseData.experts) ? caseData.experts : (caseData.experts = []));
  const find = (caseData, id) => list(caseData).find(x => x.id === id || x.personId === id) || null;
  const personOf = (caseData, x) => people().list(caseData).find(p => p.id === x.personId) || null;
  const nameOf = (caseData, x) => personOf(caseData, x)?.name || "(removed)";
  const deadlines = caseData => (caseData.expertDeadlines && typeof caseData.expertDeadlines === "object" ? caseData.expertDeadlines : (caseData.expertDeadlines = {}));

  function setDeadlines(caseData, { ours, theirs, rebuttal, source } = {}) {
    const d = deadlines(caseData);
    if (ours !== undefined) d.ours = iso(ours);
    if (theirs !== undefined) d.theirs = iso(theirs);
    if (rebuttal !== undefined) d.rebuttal = iso(rebuttal);
    if (source !== undefined) d.source = str(source).trim().slice(0, 200);
    return d;
  }

  function cleanOpinions(ops, prefix) {
    return (Array.isArray(ops) ? ops : lines(ops).map(text => ({ text }))).map((o, i) => ({
      id: o.id || `${prefix}-O${i + 1}`,
      text: str(typeof o === "string" ? o : o.text).trim().slice(0, 1000),
      elements: Array.isArray(o.elements) ? o.elements.map(str).filter(Boolean) : []
    })).filter(o => o.text);
  }

  /** Adds an expert (a person in People with the role Expert), or updates the record when they have one: { expert } or { error } */
  function save(caseData, fields = {}) {
    let x = fields.id ? find(caseData, fields.id) : null;
    if (!x) {
      const name = str(fields.name).trim();
      const existing = fields.personId ? people().list(caseData).find(p => p.id === fields.personId) : null;
      const person = existing || (name ? people().add(caseData, { name, role: "Expert", organization: fields.organization }).person : null);
      if (!person) return { error: "Name the expert." };
      if (person.role !== "Expert") person.role = "Expert";
      x = list(caseData).find(e => e.personId === person.id);
      if (!x) {
        const n = list(caseData).reduce((m, e) => Math.max(m, Number(str(e.id).replace(/\D/g, "")) || 0), 0) + 1;
        x = { id: `X${n}`, personId: person.id, side: "ours", field: "", cv: "", report: "", reportOn: "", disclosedOn: "", opinions: [], reliedOn: [], feeRate: "", feeNotes: "" };
        list(caseData).push(x);
      }
    }
    if (fields.side !== undefined) x.side = fields.side === "theirs" ? "theirs" : "ours";
    for (const k of ["field", "feeRate", "feeNotes"]) if (fields[k] !== undefined) x[k] = str(fields[k]).trim().slice(0, 300);
    for (const k of ["cv", "report"]) if (fields[k] !== undefined) x[k] = str(fields[k]);
    for (const k of ["reportOn", "disclosedOn"]) if (fields[k] !== undefined) x[k] = iso(fields[k]);
    if (fields.opinions !== undefined) x.opinions = cleanOpinions(fields.opinions, x.id);
    if (fields.reliedOn !== undefined) x.reliedOn = lines(fields.reliedOn).slice(0, 100);
    return { expert: x };
  }

  function remove(caseData, id) {
    const i = list(caseData).findIndex(x => x.id === id);
    if (i >= 0) list(caseData).splice(i, 1);
    return i >= 0;
  }

  /** What's missing: no report, no opinions, not disclosed after the deadline, their report not in the case */
  function gaps(caseData, today) {
    const d = deadlines(caseData);
    const out = [];
    for (const x of list(caseData)) {
      const who = `${nameOf(caseData, x)} (${x.side === "theirs" ? "their" : "our"} expert)`;
      if (!x.field) out.push({ id: x.id, text: `${who}: no field of expertise` });
      if (!x.report) out.push({ id: x.id, text: `${who}: no report in the case` });
      if (!x.opinions.length) out.push({ id: x.id, text: `${who}: no opinions listed` });
      if (x.side === "ours" && !x.cv) out.push({ id: x.id, text: `${who}: no CV` });
      const due = x.side === "theirs" ? d.theirs : d.ours;
      if (due && today && due < today && !x.disclosedOn) out.push({ id: x.id, text: `${who}: not disclosed, and disclosures were due ${due}` });
    }
    return out;
  }

  /** Deadline-engine entries for the disclosure dates the court set */
  function deadlineEntries(caseData) {
    const d = deadlines(caseData);
    const ours = list(caseData).filter(x => x.side !== "theirs");
    const theirs = list(caseData).filter(x => x.side === "theirs");
    const rule = d.source ? d.source : "Date set by the court";
    const out = [];
    if (d.ours) out.push({ id: "expert-ours", type: "court", kind: "expert", title: "Our expert disclosures", due: d.ours, rule, count: ours.length || 1,
      done: ours.length > 0 && ours.every(x => x.disclosedOn), steps: [`${ours.length} expert${ours.length === 1 ? "" : "s"} of ours; ${ours.filter(x => x.disclosedOn).length} disclosed.`] });
    if (d.theirs) out.push({ id: "expert-theirs", type: "court", kind: "expert", title: "Their expert disclosures due", due: d.theirs, rule, count: theirs.length || 1,
      done: theirs.length > 0 && theirs.every(x => x.disclosedOn), steps: [`${theirs.length} of their experts recorded; ${theirs.filter(x => x.disclosedOn).length} disclosed.`] });
    if (d.rebuttal) out.push({ id: "expert-rebuttal", type: "court", kind: "expert", title: "Rebuttal expert disclosures", due: d.rebuttal, rule, count: 1, done: false, steps: ["Rebuttal experts answer the other side's experts."] });
    return out;
  }

  /** Puts the expert on the case board and links each opinion to the elements it addresses: ours prove, theirs contradict */
  function linkOpinions(caseData, id) {
    const x = find(caseData, id);
    if (!x) return { error: `No expert ${id}.` };
    const B = board();
    const b = B.boardOf(caseData);
    const card = B.addCard(caseData, "person", x.personId);
    let linked = 0;
    for (const o of x.opinions) {
      for (const elId of o.elements) {
        if (!b.elements.some(e => e.id === elId)) continue;
        const target = B.addCard(caseData, "element", elId);
        if (B.connect(caseData, card.id, target.id, x.side === "theirs" ? "contradicts" : "proves", { note: `Opinion: ${o.text}` })) linked++;
      }
    }
    return { linked, card };
  }

  /** The other side's earlier testimony in the case file: transcripts where they're the witness, and pages that name them */
  function earlierTestimony(caseData, x) {
    const person = personOf(caseData, x);
    if (!person) return { transcripts: [], mentions: [] };
    // Whole words only, so an alias "Al" doesn't match a deposition of "Allen Price", and an empty alias matches nothing
    const names = [person.name, ...(person.aliases || [])].map(n => str(n).trim().toLowerCase()).filter(n => n.length > 1)
      .map(n => new RegExp(`(^|[^\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "u"));
    const transcripts = docs().exhibits(caseData).filter(ex => ex.deposition && names.some(re => re.test(str(ex.deposition.witness).toLowerCase())))
      .map(ex => ({ label: ex.id, date: str(ex.deposition.date) }));
    const own = new Set([x.report, x.cv].filter(Boolean));
    const mentions = people().mentions(caseData, person).exhibits.filter(m => !transcripts.some(t => t.label === m.label))
      .filter(m => !docs().exhibits(caseData).some(ex => ex.id === m.label && own.has(ex.uid)));
    return { transcripts, mentions };
  }

  /** A prep card for one expert (mostly the other side's): opinions, what they relied on, fees and earlier testimony */
  function prepCardHtml(caseData, id, { labelOf = u => u, elementLabel = e => e } = {}) {
    const x = find(caseData, id);
    if (!x) return "";
    const t = earlierTestimony(caseData, x);
    return `<h1>${esc(nameOf(caseData, x))}</h1>
      <p class="xp-sub">${x.side === "theirs" ? "Their" : "Our"} expert${x.field ? ` · ${esc(x.field)}` : ""}${x.report ? ` · report ${esc(labelOf(x.report))}${x.reportOn ? ` (${esc(x.reportOn)})` : ""}` : ""}${x.cv ? ` · CV ${esc(labelOf(x.cv))}` : ""}</p>
      <h2>Opinions</h2><ol>${x.opinions.map(o => `<li>${esc(o.text)}${o.elements.length ? `<br><small>Goes to: ${o.elements.map(e => esc(elementLabel(e))).join("; ")}</small>` : ""}</li>`).join("") || "<li>None recorded.</li>"}</ol>
      <h2>What they relied on</h2><ul>${x.reliedOn.map(r => `<li>${esc(r)}</li>`).join("") || "<li>Not recorded. Their report usually lists it.</li>"}</ul>
      <h2>Fees</h2><p>${esc(x.feeRate || "Not recorded")}${x.feeNotes ? ` · ${esc(x.feeNotes)}` : ""}</p>
      <h2>Earlier testimony in the case file</h2>
      <ul>${t.transcripts.map(tr => `<li>Transcript ${esc(tr.label)}${tr.date ? ` (${esc(tr.date)})` : ""}</li>`).join("")}${t.mentions.map(m => `<li>${esc(m.label)}${m.pages.length ? `, pages ${m.pages.join(", ")}` : ""} names them</li>`).join("") || (t.transcripts.length ? "" : "<li>None found in the case file.</li>")}</ul>
      <h2>Questions to think about</h2><ul><li>Does each opinion rest on the materials listed, or on assumptions?</li><li>What did they not review?</li><li>Have they said something different before, in this file or elsewhere?</li><li>How much are they paid, and how often do they work for this side?</li></ul>`;
  }

  return { list, find, nameOf, deadlines, setDeadlines, save, remove, gaps, deadlineEntries, linkOpinions, earlierTestimony, prepCardHtml };
});
