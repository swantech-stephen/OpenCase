// Stipulations (#478): facts both sides agree on, each with where the agreement came from.
//
//   caseData.stipulations = [{ id: "ST1", text, source, ref, sourceLabel, signed, signedOn, factUid, added }]
//   source: "admission" (they admitted a request or fact), "correspondence" (agreed in a letter, email or
//   conference), "signed" (a signed stipulation in the documents) or "other". ref points at the item: a fact's
//   uid, a correspondence id, an exhibit id.
//
// A stipulated fact counts as proved in the proof chart and is marked in the chronology. Suggestions come only
// from what the case records: facts they admitted, and conferences or letters whose notes say they agreed.
//
// Dual-format, no DOM code: require()d in tests, imported as a module in the browser (sets window.Stipulations).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Stipulations = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const iso = v => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : "");
  const stripRefs = t => str(t).replace(/#\[[^\]]*\]/g, "").replace(/\s{2,}/g, " ").trim();
  const SOURCES = {
    admission: "Admitted in their response",
    correspondence: "Agreed in correspondence",
    signed: "Signed stipulation",
    other: "Other"
  };

  // Reading never changes the case: a render that wrote an empty list would make a pop-out window save its older copy
  const list = caseData => (Array.isArray(caseData && caseData.stipulations) ? caseData.stipulations : []);
  const ensure = caseData => (Array.isArray(caseData.stipulations) ? caseData.stipulations : (caseData.stipulations = []));
  const facts = caseData => (Array.isArray(caseData.timeline) ? caseData.timeline : []).filter(e => e && typeof e === "object");
  const newUid = () => `ev-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  function uidOf(fact) { if (!fact.uid) fact.uid = newUid(); return fact.uid; }

  function clean(fields) {
    const source = SOURCES[fields.source] ? fields.source : "other";
    return {
      text: stripRefs(fields.text).slice(0, 2000),
      source,
      ref: str(fields.ref).slice(0, 200),
      sourceLabel: str(fields.sourceLabel).slice(0, 300),
      signed: !!fields.signed || source === "signed",
      signedOn: iso(fields.signedOn),
      factUid: str(fields.factUid).slice(0, 100)
    };
  }

  function add(caseData, fields, now = new Date()) {
    const c = clean(fields);
    if (!c.text) return { error: "Write the fact both sides agree on." };
    if (c.factUid && list(caseData).some(s => s.factUid === c.factUid)) return { error: "That fact is already stipulated." };
    if (list(caseData).some(s => s.text.toLowerCase() === c.text.toLowerCase())) return { error: "That stipulation is already on the list." };
    const n = list(caseData).reduce((m, s) => Math.max(m, Number(str(s.id).replace(/\D/g, "")) || 0), 0) + 1;
    const entry = { id: `ST${n}`, ...c, added: new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10) };
    ensure(caseData).push(entry);
    return { entry };
  }

  function update(caseData, id, fields) {
    const s = list(caseData).find(x => x.id === id);
    if (!s) return { error: `No stipulation ${id}.` };
    const c = clean({ ...s, ...fields });
    if (!c.text) return { error: "Write the fact both sides agree on." };
    Object.assign(s, c);
    return { entry: s };
  }

  function remove(caseData, id) {
    const before = list(caseData).length;
    caseData.stipulations = list(caseData).filter(s => s.id !== id);
    return before !== caseData.stipulations.length;
  }

  /** The stipulation for a fact, if any */
  const forFact = (caseData, fact) => (fact && fact.uid ? list(caseData).find(s => s.factUid === fact.uid) || null : null);
  const isStipulated = (caseData, fact) => !!forFact(caseData, fact);

  /**
   * What could be stipulated, from the record only: facts they admitted that aren't stipulated yet, and
   * correspondence whose notes say the sides agreed. Each: { text, source, ref, sourceLabel, factUid }.
   */
  function candidates(caseData) {
    const out = [];
    facts(caseData).forEach((e, i) => {
      if (str(e.status) !== "Admitted" || isStipulated(caseData, e)) return;
      const text = stripRefs(e.event || e.description);
      if (!text) return;
      out.push({ text, source: "admission", ref: uidOf(e), factUid: e.uid, sourceLabel: `Fact ${i + 1}${e.date ? ` (${e.date})` : ""}, admitted${e.response ? `: “${str(e.response).slice(0, 160)}”` : ""}` });
    });
    (Array.isArray(caseData.correspondence) ? caseData.correspondence : []).forEach(c => {
      const notes = `${str(c.topic)} ${str(c.summary)}`;
      if (!/\b(agree[sd]?|agreement|stipulat\w*|do(?:es)? not dispute|won'?t dispute|concede[sd]?)\b/i.test(notes)) return;
      if (/\b(do(?:es)?n'?t|did ?n'?t|not|won'?t|refuse[sd]?|declined?)\s+(?:to\s+)?(agree|stipulat)/i.test(notes) && !/\bdo(?:es)? not dispute\b/i.test(notes)) return;
      if (list(caseData).some(s => s.source === "correspondence" && s.ref === c.id)) return;
      out.push({ text: str(c.summary) || str(c.topic), source: "correspondence", ref: str(c.id), sourceLabel: `${c.type === "conference" ? "Conference" : "Letter"}${c.with ? ` with ${str(c.with)}` : ""}${c.date ? `, ${c.date}` : ""}`, needsRewording: true });
    });
    return out;
  }

  /** The body of a joint stipulation of facts (caption, signatures added by the screen) */
  function bodyHtml(caseData, { ours = "Plaintiff", theirs = "Defendant", ids = null } = {}) {
    const chosen = list(caseData).filter(s => !ids || ids.includes(s.id));
    if (!chosen.length) return "";
    return `<p style="text-indent:0.5in">${esc(ours)} and ${esc(theirs)} stipulate and agree that the following facts are true and need not be proved at trial:</p>
      ${chosen.map((s, i) => `<p style="text-indent:0.5in">${i + 1}. ${esc(s.text)}</p>`).join("")}
      <p style="text-indent:0.5in">This stipulation may be signed in counterparts, and a signed copy is as good as the original.</p>`;
  }

  const summary = caseData => {
    const all = list(caseData);
    return { total: all.length, signed: all.filter(s => s.signed).length, unsigned: all.filter(s => !s.signed).length };
  };

  return { SOURCES, list, add, update, remove, forFact, isStipulated, candidates, bodyHtml, summary };
});
