// Challenge the other side's expert (#728). An expert's opinion comes in only if the expert is qualified and the
// opinion rests on sufficient facts, a reliable method, and a reliable application of it to the case (Fed. R. Evid. 702
// as amended in 2023, with Daubert's factors; Georgia O.C.G.A. § 24-7-702). Pick one of their experts from Experts,
// mark each factor weak or fine with a note and a record cite (report page, deposition page:line), choose exclude or
// limit, and draft the motion and a proposed order. The filing deadline is the person's to enter (often the scheduling
// order's Daubert or motions-in-limine date). Pure logic shared with the tests; the window is open-expert-challenge.js.
//   caseData.expertChallenges = [{ id "EC1", expertId, relief "exclude"|"limit", opinionIds: [], factors: { [id]: { answer "weak"|"ok"|"", note, cite } },
//                                  deadline, deadlineSource, filedOn, hearingOn, outcome }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ExpertChallenge = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const experts = () => (isNode ? require("./experts") : self.Experts);
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isGA = law => str(law).toUpperCase() === "GA";

  const RELIEF = { exclude: "Exclude the testimony", limit: "Limit it to some opinions" };
  const ANSWERS = { "": "Not looked at", weak: "Weak: argue it", ok: "Looks fine" };
  const OUTCOMES = { "": "Not decided yet", excluded: "Excluded", limited: "Limited", denied: "Denied", withdrawn: "Withdrawn" };
  // Each factor: { id, title, ask, heading (for the motion) }.
  const FACTORS = [
    { id: "qualified", title: "Qualified for this opinion", ask: "Does their training and experience cover this exact opinion, or a nearby field?", heading: "The witness is not qualified to give this opinion" },
    { id: "facts", title: "Enough facts or data", ask: "Did they review the records that matter, or rely on assumptions, the other side's account, or facts that turned out wrong?", heading: "The opinion is not based on sufficient facts or data" },
    { id: "method", title: "A reliable method", ask: "Can they name the method and show it's used outside lawsuits? Or is it their say-so?", heading: "The opinion is not the product of reliable principles and methods" },
    { id: "application", title: "Applied reliably to this case", ask: "Did they follow their own method, or skip steps, ignore other causes, or jump from data to conclusion?", heading: "The method was not reliably applied to the facts of this case" },
    { id: "testing", title: "Tested or testable", ask: "Has the theory been tested, or can it be?", heading: "The theory has not been and cannot readily be tested" },
    { id: "error", title: "Known error rate and standards", ask: "Is there a known error rate, and standards controlling how the method is done?", heading: "There is no known error rate or controlling standard" },
    { id: "peer", title: "Peer review or publication", ask: "Has the method been published or reviewed by others in the field?", heading: "The method has not been subjected to peer review or publication" },
    { id: "acceptance", title: "Accepted in the field", ask: "Do others in the field accept it, or is it an outlier?", heading: "The method is not generally accepted in the relevant field" },
    { id: "litigation", title: "Made for this lawsuit", ask: "Did the opinion grow out of independent work, or was it developed for this case?", heading: "The opinion was developed for litigation rather than from independent research" },
    { id: "fit", title: "Fits an issue and helps the jury", ask: "Does it help with a real issue in the case, or is it common sense, a legal conclusion, or about someone's state of mind?", heading: "The opinion does not fit the issues or help the trier of fact" }
  ];

  const list = caseData => (Array.isArray(caseData && caseData.expertChallenges) ? caseData.expertChallenges : []);
  const theirExperts = caseData => experts().list(caseData).filter(x => x.side === "theirs");
  function clean(c, caseData) {
    const x = experts().list(caseData).find(e => e.id === c.expertId);
    const opIds = new Set(x ? (x.opinions || []).map(o => o.id) : []);
    const factors = {};
    for (const f of FACTORS) {
      const v = c.factors && c.factors[f.id];
      if (v && (v.answer || v.note || v.cite)) factors[f.id] = { answer: ANSWERS[v.answer] != null ? v.answer || "" : "", note: str(v.note).slice(0, 2000), cite: str(v.cite).slice(0, 300) };
    }
    return { id: str(c.id), expertId: x ? x.id : "", relief: RELIEF[c.relief] ? c.relief : "exclude",
      opinionIds: [...new Set((Array.isArray(c.opinionIds) ? c.opinionIds : []).filter(o => opIds.has(o)))], factors,
      deadline: iso(c.deadline), deadlineSource: str(c.deadlineSource).slice(0, 200), filedOn: iso(c.filedOn), hearingOn: iso(c.hearingOn),
      outcome: OUTCOMES[c.outcome] != null ? c.outcome || "" : "" };
  }
  /** Read-only list of challenges. */
  function state(caseData) { return list(caseData).filter(c => c && c.id).map(c => clean(c, caseData)); }
  function find(caseData, id) { return state(caseData).find(c => c.id === id) || null; }

  function add(caseData, fields = {}) {
    const x = experts().list(caseData).find(e => e.id === fields.expertId || e.personId === fields.expertId);
    if (!x) return { error: theirExperts(caseData).length ? "Pick which expert to challenge." : "Add their expert in Experts first (side: theirs), with the report and opinions." };
    const all = state(caseData);
    const n = all.reduce((m, c) => Math.max(m, Number(c.id.replace(/\D/g, "")) || 0), 0) + 1;
    const c = clean({ relief: "exclude", ...fields, expertId: x.id, id: `EC${n}` }, caseData);
    caseData.expertChallenges = [...all, c];
    return { challenge: c };
  }
  function edit(caseData, id, fields = {}) {
    const all = state(caseData), i = all.findIndex(c => c.id === id);
    if (i < 0) return { error: `No challenge ${id}.` };
    const cur = all[i], factors = { ...cur.factors };
    if (fields.factors && typeof fields.factors === "object") for (const [k, v] of Object.entries(fields.factors)) factors[k] = { ...(factors[k] || {}), ...(v || {}) };
    all[i] = clean({ ...cur, ...fields, factors, id, expertId: fields.expertId || cur.expertId }, caseData);
    caseData.expertChallenges = all;
    return { challenge: all[i] };
  }
  function remove(caseData, id) { caseData.expertChallenges = state(caseData).filter(c => c.id !== id); return caseData.expertChallenges; }

  function rule(law) {
    if (isGA(law)) return "O.C.G.A. § 24-7-702";
    if (!law || str(law).toUpperCase() === "US") return "Fed. R. Evid. 702";
    return "your state's expert evidence rule (Daubert or Frye)";
  }
  const weakOnes = c => FACTORS.filter(f => c.factors[f.id] && c.factors[f.id].answer === "weak");
  function summary(caseData, id) {
    const c = find(caseData, id);
    if (!c) return null;
    const x = experts().list(caseData).find(e => e.id === c.expertId);
    const looked = FACTORS.filter(f => c.factors[f.id] && c.factors[f.id].answer).length;
    return { name: x ? experts().nameOf(caseData, x) : "(removed)", field: x ? str(x.field) : "", weak: weakOnes(c).map(f => f.id), looked, of: FACTORS.length };
  }

  function warnings(caseData, id, { law = "US", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const c = find(caseData, id), out = [];
    if (!c) return out;
    const x = experts().list(caseData).find(e => e.id === c.expertId);
    if (!x) out.push("The expert was removed from Experts.");
    else {
      if (!x.report) out.push("Add their report in Experts: the motion works from what the report says and relies on.");
      if (!(x.opinions || []).length) out.push("List their opinions in Experts so you can pick which ones to challenge.");
    }
    const weak = weakOnes(c);
    if (!weak.length) out.push("Mark at least one factor weak, with what's wrong.");
    for (const f of weak) if (!c.factors[f.id].cite) out.push(`Add a record cite for "${f.title}" (report page, or deposition page:line).`);
    if (c.relief === "limit" && !c.opinionIds.length) out.push("Pick which opinions to limit or exclude.");
    if (!c.deadline) out.push("Enter the deadline: check the scheduling order for a Daubert or motions-in-limine date. Waiting until trial can waive it.");
    else if (!c.filedOn && today > c.deadline) out.push(`The deadline (${c.deadline}) has passed. A late challenge may need the court's permission.`);
    if (isGA(law)) out.push("In Georgia the court can hold a hearing on it, and must decide it no later than the final pretrial conference (O.C.G.A. § 24-7-702(d)). File early.");
    else if (!law || str(law).toUpperCase() === "US") out.push("Under Rule 702 (as amended in 2023) the side offering the expert must show it's more likely than not that each requirement is met.");
    out.push("This is information, not legal advice.");
    return out;
  }

  const para = t => `<p style="text-indent: 0.5in;">${t}</p>`;
  function motionHtml(caseData, id, { law = "US", party = "Plaintiff", name = "[Name]" } = {}) {
    const c = find(caseData, id);
    if (!c) return "";
    const x = experts().list(caseData).find(e => e.id === c.expertId), who = x ? experts().nameOf(caseData, x) : "[expert]";
    const ops = x ? (x.opinions || []).filter(o => c.opinionIds.includes(o.id)) : [];
    const weak = weakOnes(c), R = rule(law);
    const out = [
      para(`${esc(party)} moves to ${c.relief === "limit" ? "limit" : "exclude"} the testimony of ${esc(who)}${x && x.field ? `, offered as an expert in ${esc(x.field)}` : ""}, under ${esc(R)}${isGA(law) || !law || str(law).toUpperCase() === "US" ? " and Daubert v. Merrell Dow Pharmaceuticals, Inc., 509 U.S. 579 (1993)" : ""}.`),
      `<p><strong>STANDARD</strong></p>`,
      para("Expert testimony is admissible only if the witness is qualified, the testimony will help the trier of fact, it is based on sufficient facts or data, it is the product of reliable principles and methods, and the expert reliably applied those methods to the facts of the case. The court acts as gatekeeper, and the party offering the testimony bears the burden of showing each requirement is met.")
    ];
    if (c.relief === "limit" && ops.length) out.push(`<p><strong>OPINIONS CHALLENGED</strong></p><ol>${ops.map(o => `<li>${esc(o.text)}</li>`).join("")}</ol>`);
    out.push(`<p><strong>ARGUMENT</strong></p>`);
    weak.forEach((f, i) => { const v = c.factors[f.id]; out.push(`<p><strong>${i + 1}. ${esc(f.heading)}.</strong></p>`, para(`${esc(v.note || "[Explain what is wrong.]")}${v.cite ? ` (${esc(v.cite)})` : ""}`)); });
    if (!weak.length) out.push(para("[Mark the factors that are weak and explain each.]"));
    out.push(`<p><strong>CONCLUSION</strong></p>`,
      para(`${esc(party)} asks the Court to ${c.relief === "limit" ? `exclude ${ops.length ? "the opinions listed above" : "the challenged opinions"} of ${esc(who)}` : `exclude the testimony of ${esc(who)}`}${isGA(law) ? ", and to hold a hearing on this motion before the final pretrial conference" : ", and to hold a hearing if the Court finds it helpful"}.`),
      `<p>${esc(name)}<br>${esc(party)}</p>`);
    return out.join("");
  }
  function orderHtml(caseData, id, { law = "US" } = {}) {
    const c = find(caseData, id);
    if (!c) return "";
    const x = experts().list(caseData).find(e => e.id === c.expertId), who = x ? experts().nameOf(caseData, x) : "[expert]";
    const ops = x ? (x.opinions || []).filter(o => c.opinionIds.includes(o.id)) : [];
    return [para(`Having considered the motion to ${c.relief === "limit" ? "limit" : "exclude"} the testimony of ${esc(who)} under ${esc(rule(law))}, the response, and the record, the motion is GRANTED.`),
      para(c.relief === "limit" && ops.length ? `${esc(who)} may not offer these opinions at trial: ${ops.map(o => esc(o.text)).join("; ")}.` : `${esc(who)} may not offer expert testimony at trial.`),
      `<p>SO ORDERED this ____ day of __________, 20__.</p><p>______________________<br>Judge</p>`].join("");
  }

  function deadlineEntries(caseData) {
    return state(caseData).filter(c => c.deadline).map(c => {
      const s = summary(caseData, c.id);
      return { id: `expert-challenge-${c.id}`, type: "court", kind: "motion", title: `Challenge ${s.name}'s expert testimony`, due: c.deadline, rule: c.deadlineSource,
        steps: ["Finish the factors with record cites.", "File the motion and a proposed order."], servedOn: "", method: "", count: 1, done: !!c.filedOn };
    });
  }

  return { RELIEF, ANSWERS, OUTCOMES, FACTORS, theirExperts, state, find, add, edit, remove, rule, summary, warnings, motionHtml, orderHtml, deadlineEntries };
});
