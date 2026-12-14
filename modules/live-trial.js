// Live trial mode (issue #280): the courtroom screen's data. Witness checklists come from the deposition outline
// (Presentation.outlineItems) and are kept in caseData.witnessChecks; exhibits offered and admitted go to
// caseData.trialLog (Presentation.record); notes and objections go to caseData.trialNotes. Pure logic shared by the
// browser and the tests.
//
//   LiveTrial.OBJECTIONS                          ->  [{ id, label, rule, when }] the common objections with their rule
//   LiveTrial.witnesses(caseData)                 ->  the people who may testify (witnesses, parties, experts)
//   LiveTrial.checklist(caseData, personId)       ->  [{ id, section, text, done }] the witness outline as checkboxes
//   LiveTrial.setCheck(caseData, personId, id, on)
//   LiveTrial.addNote(caseData, { witness, text, kind, now })                 ->  the note, or null when empty
//   LiveTrial.logObjection(caseData, { objection, by, ruling, witness, now }) ->  the note
//   LiveTrial.notes(caseData, { day, witness })   ->  notes, oldest first
//   LiveTrial.days(caseData)                      ->  "YYYY-MM-DD" days that have notes or exhibit events, newest first
//   LiveTrial.exhibits(caseData)                  ->  [{ label, key, ex, status, latest }] trial exhibits and where each stands
//   LiveTrial.dayReport(caseData, day)            ->  plain-text report of one trial day
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LiveTrial = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const people = () => (isNode ? require("./people") : self.People);
  const deps = () => (isNode ? require("./depositions") : self.Depositions);
  const pres = () => (isNode ? require("./presentation") : self.Presentation);
  const trial = () => (isNode ? require("./trial-exhibits") : self.TrialExhibits);
  const str = v => (v == null ? "" : String(v));

  // Federal Rules of Evidence numbers; most states' evidence codes follow the same numbering (Georgia's is O.C.G.A. Title 24).
  const OBJECTIONS = [
    { id: "relevance", label: "Relevance", rule: "FRE 401, 402", when: "It doesn't make any fact that matters more or less likely." },
    { id: "prejudice", label: "Unfair prejudice", rule: "FRE 403", when: "Any value is outweighed by unfair prejudice, confusion or wasted time." },
    { id: "hearsay", label: "Hearsay", rule: "FRE 801, 802", when: "An out-of-court statement offered to prove it is true." },
    { id: "foundation", label: "Lack of personal knowledge", rule: "FRE 602", when: "The witness didn't see or hear it themselves." },
    { id: "speculation", label: "Speculation", rule: "FRE 602, 701", when: "The question asks the witness to guess." },
    { id: "leading", label: "Leading", rule: "FRE 611(c)", when: "The question suggests the answer, on direct examination." },
    { id: "compound", label: "Compound", rule: "FRE 611(a)", when: "Two questions asked as one." },
    { id: "argumentative", label: "Argumentative", rule: "FRE 611(a)", when: "Arguing with the witness rather than asking." },
    { id: "asked", label: "Asked and answered", rule: "FRE 611(a)", when: "The same question again, to repeat the answer." },
    { id: "assumes", label: "Assumes facts not in evidence", rule: "FRE 611(a)", when: "The question takes as true something not yet proved." },
    { id: "narrative", label: "Calls for a narrative", rule: "FRE 611(a)", when: "Asks the witness to tell the whole story unprompted." },
    { id: "nonresponsive", label: "Nonresponsive (move to strike)", rule: "FRE 611(a)", when: "The answer doesn't answer the question asked." },
    { id: "scope", label: "Beyond the scope", rule: "FRE 611(b)", when: "Cross goes past what was covered on direct." },
    { id: "opinion", label: "Improper opinion", rule: "FRE 701, 702", when: "A lay witness giving an expert's opinion." },
    { id: "character", label: "Improper character evidence", rule: "FRE 404", when: "Using past acts to show they acted the same way now." },
    { id: "authentication", label: "Not authenticated", rule: "FRE 901", when: "Nobody has shown the exhibit is what it claims to be." },
    { id: "best-evidence", label: "Best evidence", rule: "FRE 1002", when: "Describing a document's contents instead of offering the document." },
    { id: "settlement", label: "Settlement talks", rule: "FRE 408", when: "Offers or statements made to settle the dispute." },
    { id: "privilege", label: "Privileged", rule: "FRE 501", when: "Asks for attorney-client or other privileged communications." }
  ];
  const RULINGS = ["sustained", "overruled", "pending"];
  const TESTIFY = new Set(["Witness", "Party", "Expert"]);

  function witnesses(caseData) {
    const all = people().kept(caseData);
    const likely = all.filter(p => TESTIFY.has(p.role));
    return likely.length ? likely : all.filter(p => p.role !== "Counsel" && p.role !== "Organization");
  }

  function checklist(caseData, personId) {
    const person = people().list(caseData).find(p => p.id === personId);
    if (!person) return [];
    const done = new Set(((caseData.witnessChecks || {})[personId]) || []);
    return pres().outlineItems(deps().outlineSections(caseData, person)).map(i => ({ ...i, done: done.has(i.id) }));
  }

  function setCheck(caseData, personId, id, on) {
    const checks = caseData.witnessChecks = caseData.witnessChecks || {};
    const set = new Set(checks[personId] || []);
    if (on) set.add(str(id)); else set.delete(str(id));
    checks[personId] = [...set];
    return checks[personId];
  }

  const dayOf = now => {
    const d = new Date(now);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  let seq = 0;

  function addNote(caseData, { witness = "", text = "", kind = "note", now = new Date(), ...extra } = {}) {
    const t = str(text).trim();
    if (!t) return null;
    if (!Array.isArray(caseData.trialNotes)) caseData.trialNotes = [];
    const at = new Date(now);
    const note = { id: `tn-${at.getTime().toString(36)}-${(seq++).toString(36)}`, at: at.toISOString(), day: dayOf(at), witness: str(witness), kind, text: t.slice(0, 4000), ...extra };
    caseData.trialNotes.push(note);
    return note;
  }

  function logObjection(caseData, { objection, by = "us", ruling = "pending", witness = "", now = new Date(), note = "" } = {}) {
    const o = OBJECTIONS.find(x => x.id === objection) || { id: str(objection), label: str(objection), rule: "" };
    if (!o.label) return null;
    const r = RULINGS.includes(ruling) ? ruling : "pending";
    const who = by === "them" ? "Their objection" : "Our objection";
    const text = `${who}: ${o.label}${o.rule ? ` (${o.rule})` : ""}, ${r}${note ? `. ${str(note).trim()}` : ""}`;
    return addNote(caseData, { witness, text, kind: "objection", now, objection: o.id, by: by === "them" ? "them" : "us", ruling: r });
  }

  function notes(caseData, { day = "", witness = "" } = {}) {
    return (Array.isArray(caseData.trialNotes) ? caseData.trialNotes : [])
      .filter(n => (!day || n.day === day) && (!witness || n.witness === witness))
      .sort((a, b) => str(a.at).localeCompare(str(b.at)));
  }

  function days(caseData) {
    const set = new Set();
    (caseData.trialNotes || []).forEach(n => n.day && set.add(n.day));
    (caseData.trialLog || []).forEach(l => l.at && set.add(dayOf(l.at)));
    return [...set].sort().reverse();
  }

  function exhibits(caseData) {
    const log = Array.isArray(caseData.trialLog) ? caseData.trialLog : [];
    return trial().list(caseData).map(t => {
      const last = log.filter(l => l.key === t.key).slice(-1)[0];
      return { label: t.label, key: t.key, ex: t.ex, index: t.index, status: last ? last.status : "", latest: last ? last.at : "" };
    });
  }

  function dayReport(caseData, day) {
    const time = iso => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
    const nameOf = id => { const p = people().list(caseData).find(x => x.id === id); return p ? p.name : ""; };
    const lines = [`Trial day ${day}`, ""];
    const events = (caseData.trialLog || []).filter(l => l.at && dayOf(l.at) === day);
    lines.push("Exhibits");
    if (events.length) events.forEach(l => lines.push(`  ${time(l.at)}  ${l.label || l.key}: ${l.status}${l.note ? ` (${l.note})` : ""}`));
    else lines.push("  None offered.");
    const admitted = exhibits(caseData).filter(e => e.status === "admitted").map(e => e.label);
    lines.push(`  In evidence so far: ${admitted.length ? admitted.join(", ") : "none"}`, "");
    const dayNotes = notes(caseData, { day });
    const groups = new Map();
    dayNotes.forEach(n => { const k = n.witness || ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); });
    lines.push("Testimony and objections");
    if (!dayNotes.length) lines.push("  No notes.");
    groups.forEach((list, id) => {
      lines.push(`  ${nameOf(id) || (id ? id : "General")}`);
      list.forEach(n => lines.push(`    ${time(n.at)}  ${n.text}`));
    });
    return lines.join("\n");
  }

  return { OBJECTIONS, RULINGS, witnesses, checklist, setCheck, addNote, logObjection, notes, days, exhibits, dayReport, dayOf };
});
