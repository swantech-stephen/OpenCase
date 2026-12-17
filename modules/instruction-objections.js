// Objections to the jury charge (#735). A party can complain on appeal about an instruction given, or one refused, only
// if it objected on the record and stated the matter and the grounds distinctly: in federal court before the
// instructions and arguments are delivered (Fed. R. Civ. P. 51(c)), in Georgia before the jury returns its verdict
// (O.C.G.A. § 5-5-24(a)); otherwise only plain error is left. This keeps our requests to charge (one per claim, from
// jury-instructions.js) with what the court did with each, the court's wording to compare against our elements, and
// objections to the court's own charges, then builds a conference checklist, a script and a written list to file.
// Pure logic shared with the tests; the window is open-instruction-objections.js.
//   caseData.instructionObjections = { conferenceOn, chargedOn,
//     requests: { "<request no>": { status, courtText, grounds, raisedOn } },
//     objections: [{ id "IO1", charge, problem, grounds, cite, raisedOn, ruling }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.InstructionObjections = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const jury = () => (isNode ? require("./jury-instructions") : self.JuryInstructions);
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isGA = law => str(law).toUpperCase() === "GA";
  const clause = v => str(v).replace(/[.\s]+$/, "");

  const REQUEST_STATUS = { pending: "Not ruled on yet", given: "Given as written", modified: "Given with changes", refused: "Refused", withdrawn: "We withdrew it" };
  const PROBLEMS = {
    misstates: "Misstates the law", element: "Leaves out an element", burden: "Wrong burden of proof", evidence: "No evidence supports it",
    confusing: "Confusing or misleading", argumentative: "Comments on the evidence / one-sided", "verdict-form": "Verdict form problem", other: "Other"
  };
  const RULINGS = { pending: "No ruling yet", sustained: "Court agreed (changed it)", overruled: "Overruled" };

  function rule(law) {
    return isGA(law)
      ? { cite: "O.C.G.A. § 5-5-24(a)", when: "before the jury returns its verdict", late: "after the verdict" }
      : { cite: "Fed. R. Civ. P. 51", when: "before the instructions and arguments are delivered", late: "after the charge was given" };
  }

  const STOP = new Set("that this with from have were they their there which what when would about into than then them been your must each upon such also only other these those does will shall".split(" "));
  const words = t => str(t).toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 3 && !STOP.has(w));
  /** Our elements the court's wording doesn't seem to cover (most of an element's key words missing). */
  function missingElements(elements, courtText) {
    const have = new Set(words(courtText));
    if (!have.size) return [];
    return (elements || []).filter(e => { const w = words(e); return w.length && w.filter(x => have.has(x)).length / w.length < 0.6; });
  }
  function wrongBurden(courtText) {
    const t = str(courtText).toLowerCase();
    if (/beyond a reasonable doubt/.test(t)) return "The court's wording uses \"beyond a reasonable doubt\", a criminal standard.";
    if (/clear and convincing/.test(t)) return "The court's wording uses \"clear and convincing evidence\"; check whether the claim calls for a preponderance.";
    return "";
  }

  const raw = c => (c && c.instructionObjections && typeof c.instructionObjections === "object" ? c.instructionObjections : {});
  const cleanReq = r => ({ status: REQUEST_STATUS[r && r.status] ? r.status : "pending", courtText: str(r && r.courtText).slice(0, 8000), grounds: str(r && r.grounds).slice(0, 4000), raisedOn: iso(r && r.raisedOn) });
  const cleanObj = o => ({ id: str(o.id), charge: str(o.charge).slice(0, 300), problem: PROBLEMS[o.problem] ? o.problem : "other", grounds: str(o.grounds).slice(0, 4000),
    cite: str(o.cite).slice(0, 300), raisedOn: iso(o.raisedOn), ruling: RULINGS[o.ruling] ? o.ruling : "pending" });

  /** Read-only: our requests (one per claim, numbered as in the proposed instructions) and the objections. */
  function state(caseData) {
    const r = raw(caseData), saved = r.requests && typeof r.requests === "object" ? r.requests : {};
    const requests = jury().claims(caseData).map(c => ({ no: c.number, title: c.title, label: c.label, side: c.side, elements: c.elements, ...cleanReq(saved[c.number]) }));
    const objections = (Array.isArray(r.objections) ? r.objections : []).filter(o => o && o.id).map(cleanObj);
    return { conferenceOn: iso(r.conferenceOn), chargedOn: iso(r.chargedOn), requests, objections };
  }
  const store = caseData => {
    const r = raw(caseData);
    caseData.instructionObjections = { conferenceOn: iso(r.conferenceOn), chargedOn: iso(r.chargedOn), requests: { ...(r.requests || {}) }, objections: Array.isArray(r.objections) ? r.objections.filter(o => o && o.id).map(cleanObj) : [] };
    return caseData.instructionObjections;
  };
  function set(caseData, fields = {}) {
    const s = store(caseData);
    for (const k of ["conferenceOn", "chargedOn"]) if (fields[k] !== undefined) s[k] = iso(fields[k]);
    return state(caseData);
  }
  function setRequest(caseData, no, fields = {}) {
    const st = state(caseData), req = st.requests.find(r => r.no === Number(no));
    if (!req) return { error: `No request to charge No. ${no}.` };
    const s = store(caseData);
    s.requests[req.no] = cleanReq({ ...cleanReq(s.requests[req.no]), ...fields });
    return { request: state(caseData).requests.find(r => r.no === req.no) };
  }
  function addObjection(caseData, fields = {}) {
    if (!str(fields.charge)) return { error: "Say which charge you object to." };
    const s = store(caseData), n = s.objections.reduce((m, o) => Math.max(m, Number(o.id.replace(/\D/g, "")) || 0), 0) + 1;
    const objection = cleanObj({ ...fields, id: `IO${n}` });
    s.objections.push(objection);
    return { objection };
  }
  function editObjection(caseData, id, fields = {}) {
    const s = store(caseData), i = s.objections.findIndex(o => o.id === id);
    if (i < 0) return { error: `No objection ${id}.` };
    s.objections[i] = cleanObj({ ...s.objections[i], ...fields, id });
    return { objection: s.objections[i] };
  }
  function removeObjection(caseData, id) { const s = store(caseData); s.objections = s.objections.filter(o => o.id !== id); return state(caseData); }

  /** Each request and objection, with what it still needs to be preserved. */
  function review(caseData, { law = "US" } = {}) {
    const st = state(caseData), R = rule(law), out = [];
    const late = d => st.chargedOn && d && (isGA(law) ? false : d > st.chargedOn);
    for (const q of st.requests) {
      const flags = [], missing = missingElements(q.elements, q.courtText), burden = wrongBurden(q.courtText);
      if (q.courtText && missing.length) flags.push(...missing.map(m => `The court's wording seems to leave out: ${m}`));
      if (burden) flags.push(burden);
      let status = "ok", advice = "";
      if (q.status === "pending") { status = "needs-ruling"; advice = "Ask the court to rule on this request on the record."; }
      else if (q.status === "refused" || q.status === "modified" || flags.length) {
        if (!q.grounds) { status = "needs-objection"; advice = `Object on the record ${R.when}, saying what's wrong and why.`; }
        else if (!q.raisedOn) { status = "not-on-record"; advice = "Note the date you stated it on the record (a written objection alone may not be enough)."; }
        else if (late(q.raisedOn)) { status = "late"; advice = `Stated ${R.late}; it may be reviewable only for plain error.`; }
        else { status = "preserved"; advice = "Preserved if the grounds were stated distinctly."; }
      } else if (q.status === "given") advice = "Given as you asked.";
      else advice = "Withdrawn.";
      out.push({ ref: `request:${q.no}`, label: `Request to Charge No. ${q.no}`, title: q.title, status, advice, flags });
    }
    for (const o of st.objections) {
      let status, advice;
      if (!o.grounds) { status = "needs-objection"; advice = "State the ground distinctly: what's wrong with the charge and what it should say."; }
      else if (!o.raisedOn) { status = "not-on-record"; advice = `Say it on the record ${R.when} and note the date.`; }
      else if (late(o.raisedOn)) { status = "late"; advice = `Stated ${R.late}; it may be reviewable only for plain error.`; }
      else if (o.ruling === "pending") { status = "needs-ruling"; advice = "Ask the court to rule on the objection."; }
      else { status = "preserved"; advice = o.ruling === "sustained" ? "The court changed the charge." : "Overruled, and preserved for appeal."; }
      out.push({ ref: `objection:${o.id}`, label: o.id, title: o.charge, status, advice, flags: [] });
    }
    return out;
  }
  const STATUS = { "needs-ruling": "Get a ruling", "needs-objection": "Object, with grounds", "not-on-record": "Put it on the record", late: "Late", preserved: "Preserved", ok: "Nothing needed" };
  function counts(caseData, opts) { const c = {}; for (const r of review(caseData, opts)) c[r.status] = (c[r.status] || 0) + 1; return c; }

  function checklist(caseData, { law = "US" } = {}) {
    const R = rule(law), st = state(caseData);
    return [
      { done: st.requests.length > 0, text: "File your written requests to charge by the court's deadline (Trial → Jury instructions drafts them, one per claim)." },
      { done: !!st.conferenceOn, text: "At the charge conference, get a ruling on each request and the court's proposed charges and verdict form; ask for a copy." },
      { done: st.requests.every(q => q.status !== "pending"), text: "Record what the court did with each request: given, given with changes, or refused." },
      { done: st.requests.every(q => !q.courtText || !missingElements(q.elements, q.courtText).length), text: "Compare the court's wording with each element you must prove (paste it in to check)." },
      { done: review(caseData, { law }).every(r => r.status !== "needs-objection"), text: `Object on the record ${R.when}: name the charge and state the ground distinctly (${R.cite}).` },
      { done: false, text: "Object again after the charge is read if the judge asks for exceptions, or if what was read differs from what was agreed." },
      { done: false, text: "File the written objections so the record has them, and make sure the reporter is taking down the conference." }
    ];
  }

  function warnings(caseData, { law = "US" } = {}) {
    const R = rule(law), out = [], st = state(caseData);
    if (!st.requests.length) out.push("Add the claims (counts) first: requests to charge are made one per claim.");
    if (!isGA(law)) out.push("In federal court, a refused request is preserved if you asked for it properly and the court rejected it in a definitive ruling on the record; otherwise also object (Rule 51(d)(1)(B)).");
    else out.push("In Georgia, an objection must state distinctly the matter objected to and the grounds, before the jury returns its verdict (O.C.G.A. § 5-5-24(a)).");
    out.push(`Without a timely objection (${R.cite}), an appeal court reviews the charge only for plain error, which is much harder to win.`);
    out.push("This is information, not legal advice.");
    return out;
  }

  function scriptText(caseData, { law = "US" } = {}) {
    const st = state(caseData), R = rule(law), lines = ["Your Honor, before the jury is charged, I have objections to state for the record."];
    for (const q of st.requests) {
      if (!(q.status === "refused" || q.status === "modified") && !(q.grounds && q.courtText)) continue;
      const what = q.status === "refused" ? `the refusal of our Request to Charge No. ${q.no} (${q.title})` : `the charge on ${q.title} as modified from our Request No. ${q.no}`;
      lines.push(`I object to ${what}. ${clause(q.grounds) || "[the ground: what's wrong and what it should say]"}.`);
    }
    for (const o of st.objections) lines.push(`I object to the charge on ${o.charge}: ${PROBLEMS[o.problem].toLowerCase()}. ${clause(o.grounds) || "[the ground]"}${o.cite ? ` (${o.cite})` : ""}.`);
    if (lines.length === 1) lines.push("[Name each charge you object to and the ground.]");
    lines.push(`I ask that these objections be noted under ${R.cite}. Thank you, Your Honor.`);
    return lines.join("\n");
  }

  const para = t => `<p style="text-indent: 0.5in;">${t}</p>`;
  function objectionsHtml(caseData, { law = "US", party = "Plaintiff", name = "[Name]" } = {}) {
    const st = state(caseData), R = rule(law);
    const reqs = st.requests.filter(q => q.status === "refused" || q.status === "modified" || q.grounds);
    const parts = [para(`${esc(party)} states the following objections to the Court's charge to the jury and to the refusal of requested charges, under ${esc(R.cite)}.`)];
    if (reqs.length) {
      parts.push(`<p><strong>Requests to charge refused or modified</strong></p>`);
      for (const q of reqs) parts.push(para(`Request to Charge No. ${q.no} (${esc(q.title)}) was ${q.status === "refused" ? "refused" : q.status === "modified" ? "given with changes" : esc(REQUEST_STATUS[q.status].toLowerCase())}. ${esc(clause(q.grounds) || "[Grounds]")}.${q.raisedOn ? ` This objection was stated on the record on ${esc(q.raisedOn)}.` : ""}`));
    }
    if (st.objections.length) {
      parts.push(`<p><strong>Objections to the Court's charge</strong></p>`);
      for (const o of st.objections) parts.push(para(`The charge on ${esc(o.charge)}: ${esc(PROBLEMS[o.problem].toLowerCase())}. ${esc(clause(o.grounds) || "[Grounds]")}${o.cite ? ` (${esc(o.cite)})` : ""}.${o.raisedOn ? ` Stated on the record on ${esc(o.raisedOn)}.` : ""}`));
    }
    parts.push(para(`${esc(party)} asks that these objections be made part of the record.`));
    parts.push(`<p>${esc(name)}<br>${esc(party)}</p>`);
    return parts.join("");
  }

  return { REQUEST_STATUS, PROBLEMS, RULINGS, STATUS, rule, missingElements, wrongBurden, state, set, setRequest, addObjection, editObjection, removeObjection, review, counts, checklist, warnings, scriptText, objectionsHtml };
});
