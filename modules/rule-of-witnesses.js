// The rule of witnesses (#740). Either side can ask the court to exclude witnesses from the courtroom so they can't hear
// each other testify (Fed. R. Evid. 615; O.C.G.A. § 24-6-615). A party who is a person, an organization's designated
// representative, and a person shown to be essential to presenting the case (often an expert) can stay. This sorts
// the trial witnesses from People into excluded and exempt, keeps a log of violations, and builds the script to invoke
// it, what to tell our witnesses, and a written request. Pure logic shared with the tests; the window is
// open-rule-of-witnesses.js.
//   caseData.ruleOfWitnesses = { invokedOn, invokedBy "us"|"them"|"", people: { [personId]: { status, reason, toldOn } },
//                                violations: [{ id "V1", who, what, on, action }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RuleOfWitnesses = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isGA = law => str(law).toUpperCase() === "GA";

  const STATUS = { excluded: "Excluded (waits outside)", party: "Party (may stay)", representative: "Company representative (may stay)", essential: "Essential, e.g. expert (ask to keep)", "not-testifying": "Not testifying" };
  const EXEMPT = new Set(["party", "representative", "essential"]);
  const ACTIONS = { none: "Nothing yet", objected: "Objected", "testimony-excluded": "Testimony excluded", "jury-told": "Jury told about it", allowed: "Allowed anyway" };
  const BY = { "": "Not invoked yet", us: "We invoked it", them: "They invoked it" };

  const rule = law => (isGA(law) ? "O.C.G.A. § 24-6-615" : "Fed. R. Evid. 615");
  const raw = c => (c && c.ruleOfWitnesses && typeof c.ruleOfWitnesses === "object" ? c.ruleOfWitnesses : {});
  const witnesses = c => (Array.isArray(c && c.people) ? c.people : []).filter(p => p && p.id && !p.proposed && ["Party", "Witness", "Expert"].includes(p.role));
  const defaultStatus = p => (p.role === "Party" ? "party" : "excluded");
  const cleanPerson = (p, saved = {}) => ({ status: STATUS[saved.status] ? saved.status : defaultStatus(p), reason: str(saved.reason).slice(0, 1000), toldOn: iso(saved.toldOn) });
  const cleanV = v => ({ id: str(v.id), who: str(v.who).slice(0, 100), what: str(v.what).slice(0, 2000), on: iso(v.on), action: ACTIONS[v.action] ? v.action : "none" });

  /** Read-only: the trial witnesses with their status, and the violation log. */
  function state(caseData) {
    const r = raw(caseData), saved = r.people && typeof r.people === "object" ? r.people : {};
    return {
      invokedOn: iso(r.invokedOn), invokedBy: BY[r.invokedBy] !== undefined ? str(r.invokedBy) : "",
      people: witnesses(caseData).map(p => ({ id: p.id, name: str(p.name), role: p.role, organization: str(p.organization), ...cleanPerson(p, saved[p.id]) })),
      violations: (Array.isArray(r.violations) ? r.violations : []).filter(v => v && v.id).map(cleanV)
    };
  }
  const store = caseData => {
    const r = raw(caseData);
    caseData.ruleOfWitnesses = { invokedOn: iso(r.invokedOn), invokedBy: BY[r.invokedBy] !== undefined ? str(r.invokedBy) : "", people: { ...(r.people || {}) }, violations: (Array.isArray(r.violations) ? r.violations : []).filter(v => v && v.id).map(cleanV) };
    return caseData.ruleOfWitnesses;
  };
  function set(caseData, fields = {}) {
    const s = store(caseData);
    if (fields.invokedOn !== undefined) s.invokedOn = iso(fields.invokedOn);
    if (fields.invokedBy !== undefined) s.invokedBy = BY[fields.invokedBy] !== undefined ? str(fields.invokedBy) : "";
    return state(caseData);
  }
  function setPerson(caseData, id, fields = {}) {
    const p = witnesses(caseData).find(x => x.id === id);
    if (!p) return { error: "That person isn't on the witness list (People: a party, witness or expert)." };
    const s = store(caseData);
    s.people[id] = cleanPerson(p, { ...cleanPerson(p, s.people[id]), ...fields });
    return { person: state(caseData).people.find(x => x.id === id) };
  }
  function addViolation(caseData, fields = {}) {
    if (!str(fields.what)) return { error: "Say what happened (for example, a witness sat in during testimony or talked about it)." };
    const s = store(caseData), n = s.violations.reduce((m, v) => Math.max(m, Number(v.id.replace(/\D/g, "")) || 0), 0) + 1;
    const violation = cleanV({ ...fields, id: `V${n}` });
    s.violations.push(violation);
    return { violation };
  }
  function editViolation(caseData, id, fields = {}) {
    const s = store(caseData), i = s.violations.findIndex(v => v.id === id);
    if (i < 0) return { error: `No violation ${id}.` };
    s.violations[i] = cleanV({ ...s.violations[i], ...fields, id });
    return { violation: s.violations[i] };
  }
  function removeViolation(caseData, id) { const s = store(caseData); s.violations = s.violations.filter(v => v.id !== id); return state(caseData); }

  function groups(caseData) {
    const st = state(caseData);
    return { excluded: st.people.filter(p => p.status === "excluded"), exempt: st.people.filter(p => EXEMPT.has(p.status)), notTestifying: st.people.filter(p => p.status === "not-testifying") };
  }

  function warnings(caseData, { law = "US" } = {}) {
    const st = state(caseData), g = groups(caseData), out = [];
    if (!st.people.length) out.push("Add the trial witnesses in People (parties, witnesses and experts) first.");
    if (!st.invokedBy) out.push("The rule isn't automatic in every court: ask for it at the start of trial, before the first witness testifies.");
    const reps = st.people.filter(p => p.status === "representative");
    if (reps.length > 1) out.push("Usually only one representative per organization party may stay. Check which one is designated.");
    for (const p of st.people.filter(p => p.status === "essential" && !p.reason)) out.push(`Say why ${p.name} is essential to presenting the case; the court must be shown that, it isn't assumed.`);
    if (st.people.some(p => p.status === "representative" && p.role === "Party")) out.push("A party who is a person may stay anyway; the representative exemption is for an organization.");
    const untold = g.excluded.filter(p => !p.toldOn);
    if (st.invokedBy && untold.length) out.push(`Tell ${untold.map(p => p.name).join(", ")} the rule is in effect: wait outside, and don't discuss testimony with other witnesses.`);
    if (isGA(law)) out.push("In Georgia, a violation usually goes to the witness's credibility rather than keeping the testimony out (O.C.G.A. § 24-6-615).");
    else out.push("Under Rule 615 the court can also order that excluded witnesses not be told about trial testimony or see transcripts.");
    out.push("This is information, not legal advice.");
    return out;
  }

  function scriptText(caseData, { law = "US" } = {}) {
    const g = groups(caseData);
    const lines = [`Your Honor, before the first witness, we invoke the rule of witnesses under ${rule(law)} and ask that all witnesses other than the parties be excluded from the courtroom and instructed not to discuss their testimony.`];
    const ess = g.exempt.filter(p => p.status === "essential");
    for (const p of ess) lines.push(`We ask that ${p.name} be allowed to remain, because ${str(p.reason).replace(/[.\s]+$/, "") || "[why this person is essential to presenting the case]"}.`);
    const rep = g.exempt.find(p => p.status === "representative");
    if (rep) lines.push(`${rep.name} is the designated representative of ${rep.organization || "[the organization]"} and will remain.`);
    lines.push("Thank you, Your Honor.");
    return lines.join("\n");
  }
  function instructionText(caseData) {
    return [
      "The judge has ordered that witnesses wait outside the courtroom until they're called (the rule of witnesses).",
      "- Wait outside until you're called. After you testify, ask before you come back in.",
      "- Don't talk with other witnesses about your testimony or theirs, and don't read or watch anything about what others said in court.",
      "- If someone tries to talk to you about the testimony, say you can't, and tell me.",
      "- Just tell the truth about what you know."
    ].join("\n");
  }
  const para = t => `<p style="text-indent: 0.5in;">${t}</p>`;
  function motionHtml(caseData, { law = "US", party = "Plaintiff", name = "[Name]" } = {}) {
    const g = groups(caseData);
    const ess = g.exempt.filter(p => p.status === "essential");
    return [
      para(`${esc(party)} asks the Court, under ${esc(rule(law))}, to order that witnesses be excluded from the courtroom so that they cannot hear the testimony of other witnesses, and that they be instructed not to discuss their testimony with one another.`),
      g.excluded.length ? para(`The witnesses to be excluded include: ${g.excluded.map(p => esc(p.name)).join("; ")}.`) : "",
      ess.length ? para(`${esc(party)} asks that the following persons be permitted to remain as essential to the presentation of ${esc(party.toLowerCase())}'s case: ${ess.map(p => `${esc(p.name)} (${esc(str(p.reason).replace(/[.\s]+$/, "") || "[reason]")})`).join("; ")}.`) : "",
      para(`${esc(party)} asks that the Court grant this request.`),
      `<p>${esc(name)}<br>${esc(party)}</p>`
    ].join("");
  }

  return { STATUS, EXEMPT, ACTIONS, BY, rule, state, set, setPerson, addViolation, editViolation, removeViolation, groups, warnings, scriptText, instructionText, motionHtml };
});
