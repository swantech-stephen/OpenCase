// Paternity (#889). A parent, or someone who may be the parent, who needs a court (or the child support agency) to
// establish a child's legal parents so custody, parenting time and support can follow. Keeps the child, the other
// parent, a signed acknowledgment of paternity and its rescission window, the steps (petition, service, genetic
// testing, hearing, order, birth certificate), and drafts a petition worksheet, a request for genetic testing and a
// letter asking the child support agency to open a case. Kept as:
//
//   caseData.paternity = { role: ""|mother|father|alleged|other, child, childBorn, otherParent, married: ""|yes|no,
//     acknowledged: ""|yes|no|unsure, acknowledgedOn, filedOn, servedOn, testOn, testResult: ""|match|excluded|pending,
//     hearingOn, orderOn, agencyCase, notes, done: { <step id>: true } }
//
// Pure logic with no DOM code, shared by the browser (window.Paternity) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Paternity = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");

  // What some states say. Short summaries: read the statute. respond: days to answer after service.
  const STATES = {
    GA: { respond: 30, court: "superior court", cite: "O.C.G.A. §§ 19-7-22, 19-7-46.1, 19-7-43", legitimation: true, text: "A father not married to the mother must also file a petition to legitimate the child to get custody or parenting time rights" },
    CA: { respond: 30, court: "superior court (family)", cite: "Cal. Fam. Code §§ 7573, 7575, 7630, 7551", text: "A signed Voluntary Declaration of Parentage has the effect of a judgment; it can be rescinded within 60 days" },
    TX: { respond: 20, mondayRule: true, court: "district court", cite: "Tex. Fam. Code §§ 160.204, 160.307, 160.502, 160.308", text: "An acknowledgment can be rescinded within 60 days; after that it can be challenged only for fraud, duress or mistake, within four years" },
    FL: { respond: 20, court: "circuit court", cite: "Fla. Stat. §§ 742.011, 742.12, 742.10", text: "A signed acknowledgment becomes a legal finding of paternity after 60 days unless rescinded" },
    NY: { respond: 20, court: "family court", cite: "N.Y. Fam. Ct. Act §§ 516-a, 522, 532", text: "An acknowledgment can be rescinded within 60 days; a court can order genetic tests unless that's not in the child's best interests (equitable estoppel)" },
    OH: { respond: 28, court: "juvenile court or the child support agency", cite: "Ohio Rev. Code §§ 3111.04, 3111.25, 3111.28", text: "The child support enforcement agency can order genetic testing and make an administrative paternity determination" },
    IL: { respond: 30, court: "circuit court", cite: "750 ILCS 46/302, 46/307, 46/401", text: "A Voluntary Acknowledgment of Paternity can be rescinded within 60 days" },
    PA: { respond: 20, court: "court of common pleas", cite: "23 Pa. C.S. §§ 5103, 5104, 4343", text: "An acknowledgment can be rescinded within 60 days; courts may apply paternity by estoppel" },
    NC: { respond: 30, court: "district court", cite: "N.C. Gen. Stat. §§ 49-14, 110-132, 8-50.1", text: "An affidavit of parentage can be rescinded within 60 days" },
    VA: { respond: 21, court: "juvenile and domestic relations district court", cite: "Va. Code §§ 20-49.1, 20-49.2, 20-49.3", text: "An acknowledgment can be rescinded within 60 days" }
  };
  const ROLE = { mother: "I'm the mother", father: "I'm the father", alleged: "Someone says I'm the father", other: "Other (grandparent, agency, guardian)" };
  const YN = { yes: "Yes", no: "No", unsure: "Not sure" };
  const RESULT = { match: "Shows the man is the father", excluded: "Excludes him", pending: "Waiting for results" };
  const TEXT = ["child", "otherParent", "agencyCase", "notes"];
  const DATES = ["childBorn", "acknowledgedOn", "filedOn", "servedOn", "testOn", "hearingOn", "orderOn"];
  const STEPS = [
    { id: "agency", text: "Ask the child support agency to open a case (it can establish paternity and support, often for free)", when: () => true },
    { id: "petition", text: "File a petition to establish parentage (paternity) in the family court", when: t => t.role !== "alleged" },
    { id: "service", text: "Serve the other parent and file proof of service", when: t => t.role !== "alleged" },
    { id: "response", text: "File a response, and ask for genetic testing if paternity is in question", when: t => t.role === "alleged" },
    { id: "test", text: "Genetic (DNA) test at an accredited lab, with ID and chain of custody", when: t => t.acknowledged !== "yes" || t.testResult },
    { id: "hearing", text: "Hearing on parentage, with custody, parenting time and support if asked", when: () => true },
    { id: "order", text: "Order establishing parentage", when: () => true },
    { id: "birth", text: "Ask the vital records office to add the father to the birth certificate (and change the child's name if the order allows)", when: () => true },
    { id: "custody", text: "Parenting plan and child support order", when: () => true }
  ];

  function read(caseData) {
    const t = caseData && caseData.paternity && typeof caseData.paternity === "object" ? caseData.paternity : {};
    const out = { role: ROLE[t.role] ? t.role : "", married: YN[t.married] && t.married !== "unsure" ? t.married : "", acknowledged: YN[t.acknowledged] ? t.acknowledged : "",
      testResult: RESULT[t.testResult] ? t.testResult : "",
      done: t.done && typeof t.done === "object" ? Object.fromEntries(STEPS.filter(s => t.done[s.id] === true).map(s => [s.id, true])) : {} };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.paternity = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    const enums = [["role", ROLE], ["married", { yes: 1, no: 1 }], ["acknowledged", YN], ["testResult", RESULT]];
    for (const [k, m] of enums) if (k in f && str(f[k]) && !m[f[k]]) return { error: `${k} is one of: ${Object.keys(m).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 3000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    enums.forEach(([k]) => { if (k in f) t[k] = str(f[k]); });
    save(caseData, t);
    return { record: t };
  }
  function check(caseData, step, on = true) {
    if (!STEPS.some(s => s.id === step)) return { error: `Step is one of: ${STEPS.map(s => s.id).join(", ")}.` };
    const t = read(caseData);
    if (on) t.done[step] = true; else delete t.done[step];
    save(caseData, t);
    return { step, done: !!on };
  }

  function state(caseData) {
    const j = str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase() || "GA";
    return STATES[j] ? { id: j, ...STATES[j] } : null;
  }
  function dates(caseData) {
    const t = read(caseData), st = state(caseData), out = { responseDue: "", rescindBy: "" };
    if (t.servedOn && st) {
      const d = addDays(t.servedOn, st.respond);
      out.responseDue = st.mondayRule ? addDays(d, ((8 - new Date(`${d}T12:00:00Z`).getUTCDay()) % 7) || 7) : d;
    }
    if (t.acknowledged === "yes" && t.acknowledgedOn) out.rescindBy = addDays(t.acknowledgedOn, 60);
    return out;
  }
  const steps = caseData => { const t = read(caseData); return STEPS.filter(s => s.when(t)).map(s => ({ id: s.id, text: s.text, done: !!t.done[s.id] })); };

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), st = state(caseData), d = dates(caseData), out = [];
    out.push("If you or the child are in danger, call 911. Ask the court about keeping your address confidential and about a protective order; see Protection from abuse or stalking.");
    if (t.married === "yes") out.push("When the mother was married at the birth (or within about 300 days before it), most states presume her husband is the legal father. Changing that usually needs a court case, and the husband must get notice.");
    if (t.acknowledged === "yes") {
      out.push("A signed acknowledgment of paternity usually has the same effect as a court order. It can generally be rescinded within 60 days; after that, only for fraud, duress or a material mistake of fact.");
      if (d.rescindBy) out.push(d.rescindBy < today ? `The 60 days to rescind ended ${d.rescindBy}.` : `The 60 days to rescind end ${d.rescindBy}.`);
    }
    if (t.role === "alleged") out.push("If you're served with a paternity case, respond by the deadline. You can ask for a genetic test before agreeing; if you don't respond, the court can find you're the father and set support.");
    if (d.responseDue && t.role === "alleged" && !t.done.response) out.push(d.responseDue < today ? `The response was due ${d.responseDue}. Ask the clerk right away what you can still file.` : `Response due ${d.responseDue}.`);
    if (t.testResult === "excluded") out.push("A test that excludes a man usually ends the case against him; ask the court to dismiss and to address any support already ordered.");
    if (t.testResult === "match") out.push("A test showing 99% or more usually creates a presumption of paternity; the next questions are custody, parenting time and support.");
    if (st) out.push(`${st.id}: paternity cases are in the ${st.court}. ${st.text}. (${st.cite}; check the statute.)`);
    else out.push("Look up your state's parentage act and the family court's forms; the child support agency can also help.");
    if (st && st.legitimation && (t.role === "father" || t.role === "alleged")) out.push("Georgia: being named the biological father doesn't by itself give custody or visitation rights; file a petition to legitimate.");
    out.push("Child support agencies, family law facilitators and legal aid can help. Information, not legal advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  function petitionHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), st = state(caseData);
    return p("<strong>Worksheet: petition to establish parentage</strong>") +
      p(`Use the ${esc(st ? st.court : "family court")}'s form. This gathers what it asks.`) +
      p(`<strong>Petitioner:</strong> ${esc(name || "[your name]")} (${esc(ROLE[t.role] || "[role]")}). <strong>Respondent:</strong> ${esc(t.otherParent || "[other parent]")}.`) +
      p(`<strong>Child:</strong> ${esc(t.child || "[name]")}, born ${t.childBorn ? esc(longDate(t.childBorn)) : "[date]"}.`) +
      p(`<strong>Were the parents married to each other?</strong> ${t.married === "yes" ? "Yes" : t.married === "no" ? "No" : "[yes or no]"}. <strong>Acknowledgment of paternity signed?</strong> ${t.acknowledged === "yes" ? `Yes${t.acknowledgedOn ? `, on ${esc(longDate(t.acknowledgedOn))}` : ""}` : t.acknowledged === "no" ? "No" : "[yes, no or not sure]"}.`) +
      p("<strong>Asking the court to:</strong> find that [name] is the child's legal father; order genetic testing if paternity is disputed; set a parenting plan (custody and parenting time); set child support under the state guidelines, including health insurance; and order the birth certificate amended.") +
      (t.agencyCase ? p(`<strong>Child support agency case:</strong> ${esc(t.agencyCase)}.`) : "");
  }
  function testRequestHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return p("<strong>Request for genetic testing</strong>") +
      p(`${esc(name || "[Your name]")} asks the court to order genetic (DNA) testing of ${esc(t.child || "[child]")}, ${esc(t.otherParent || "[the other party]")} and ${esc(name || "[you]")} to decide whether ${t.role === "mother" ? esc(t.otherParent || "[the alleged father]") : "the alleged father"} is the child's biological father.`) +
      p("The test should be done by an accredited laboratory (AABB), with each person's identity checked and photographed and a chain of custody for each sample, so the result is admissible.") +
      p("I ask that the cost be [paid by the party found to be the father / split / advanced by the child support agency] and that the results be filed with the court and sent to both parties.") +
      p(`Signed: ${esc(name || "[name]")} &nbsp; Date: ________`);
  }
  function agencyHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(esc(longDate(today))) + p("[Child support agency]<br>[Address]") +
      p(`<strong>Re: Request to open a case to establish paternity and support for ${esc(t.child || "[child]")}</strong>`) +
      p(`I ask the agency to open a case to establish paternity and child support for ${esc(t.child || "[child]")}, born ${t.childBorn ? esc(longDate(t.childBorn)) : "[date]"}. The other parent is ${esc(t.otherParent || "[name]")}, [address or last known address, employer, phone].`) +
      p("Please send me the application and tell me what documents you need (birth certificate, proof of income, any acknowledgment of paternity).") +
      p("Sincerely,") + p(`${esc(name || "[Your name]")}<br>[Phone and email]`);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule, type = "filing") => { if (due && due >= today) out.push({ id: eid, type, kind: "paternity", title, due, rule, steps: [], servedOn: t.servedOn, method: "", count: 1, done: false }); };
    if (t.role === "alleged" && !t.done.response) push("ptn-response", "Paternity response due", d.responseDue, "Time to respond after service");
    push("ptn-rescind", "Last day to rescind the acknowledgment of paternity", d.rescindBy, "60 days after signing");
    if (!t.testResult || t.testResult === "pending") push("ptn-test", "Genetic test appointment", t.testOn, "Bring photo ID; the child too", "event");
    push("ptn-hearing", "Paternity hearing", t.hearingOn, "Bring the test results, the birth certificate and proof of income", "event");
    return out;
  }

  return { STATES, ROLE, YN, RESULT, STEPS, read, set, check, state, dates, steps, warnings, petitionHtml, testRequestHtml, agencyHtml, deadlineEntries };
});
