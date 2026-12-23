// Ask to appeal a ruling before the case ends (#725). Most orders can be appealed only after final judgment, but a few
// can go up now: an order the trial judge certifies (28 U.S.C. § 1292(b): petition the court of appeals within 10 days
// of the certifying order; Georgia's certificate of immediate review, O.C.G.A. § 5-6-34(b): the judge must sign it
// within 10 days of the order, then the application is due within 10 days of the certificate), and orders on
// injunctions, which can be appealed directly (§ 1292(a)(1); O.C.G.A. § 5-6-34(a)(4)). Picks the ruling (from After a
// ruling, caseData.rulings), weighs the certification questions, tracks both 10-day clocks, and drafts the motion for
// certification and the petition or application. Pure logic shared with the tests; the window is
// open-interlocutory-appeal.js.
//   caseData.interlocutory = { rulingId, title, enteredOn, route, question, answers: { controlling, difference, advance },
//                              certAskedOn, certifiedOn, petitionFiledOn, outcome }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.InterlocutoryAppeal = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const addDays = (d, n) => { const [y, m, day] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, day) + n * 86400000).toISOString().slice(0, 10); };
  const isNode = typeof module === "object" && module.exports;
  const clerk = () => (isNode ? require("./clerk-dates") : self.ClerkDates);
  const roll = d => { const C = clerk(); return d && C && C.rollToCourtDay ? C.rollToCourtDay(d).date : d; };
  const isGA = law => str(law).toUpperCase() === "GA";

  const ROUTES = { certified: "The judge certifies it for immediate review", injunction: "It grants or denies an injunction (appeal now as of right)" };
  const ANSWERS = { yes: "Yes", no: "No", unsure: "Not sure" };
  const QUESTIONS = [
    { key: "controlling", text: "Is it a pure question of law that controls the outcome (for example, whether a claim exists, or which law applies), not a dispute about facts?" },
    { key: "difference", text: "Do courts disagree on it, or is it new, so reasonable judges could decide it differently?" },
    { key: "advance", text: "Would deciding it now end the case or save a trial, instead of slowing things down?" }
  ];
  const OUTCOMES = { "": "Not decided yet", certDenied: "Trial judge refused to certify", granted: "Appeal accepted", denied: "Appeal court declined", decided: "Appeal decided" };

  const rulings = caseData => (Array.isArray(caseData && caseData.rulings) ? caseData.rulings : []);

  /** Read-only: never adds caseData.interlocutory just by looking. */
  function state(caseData) {
    const v = caseData && caseData.interlocutory && typeof caseData.interlocutory === "object" ? caseData.interlocutory : {};
    const r = v.rulingId ? rulings(caseData).find(x => x.id === v.rulingId) : null, a = v.answers && typeof v.answers === "object" ? v.answers : {};
    return { rulingId: r ? r.id : "", title: str(v.title || (r && r.title)).slice(0, 300), enteredOn: iso(v.enteredOn || (r && r.enteredOn)),
      route: ROUTES[v.route] ? v.route : "certified", question: str(v.question).slice(0, 2000),
      answers: Object.fromEntries(QUESTIONS.map(q => [q.key, ANSWERS[a[q.key]] ? a[q.key] : "unsure"])),
      certAskedOn: iso(v.certAskedOn), certifiedOn: iso(v.certifiedOn), petitionFiledOn: iso(v.petitionFiledOn), outcome: OUTCOMES[v.outcome] != null ? v.outcome || "" : "" };
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    if ("rulingId" in f) {
      const r = rulings(caseData).find(x => x.id === f.rulingId);
      v.rulingId = r ? r.id : "";
      if (r) { v.title = str(r.title); v.enteredOn = iso(r.enteredOn); }
    }
    if ("title" in f) v.title = str(f.title).slice(0, 300);
    if (ROUTES[f.route]) v.route = f.route;
    if ("question" in f) v.question = str(f.question).slice(0, 2000);
    if (f.answers && typeof f.answers === "object") for (const q of QUESTIONS) if (ANSWERS[f.answers[q.key]]) v.answers[q.key] = f.answers[q.key];
    for (const k of ["enteredOn", "certAskedOn", "certifiedOn", "petitionFiledOn"]) if (k in f) v[k] = iso(f[k]);
    if ("outcome" in f && OUTCOMES[f.outcome] != null) v.outcome = f.outcome;
    caseData.interlocutory = v;
    return v;
  }

  /** The clocks: GA certificate by (order + 10), petition/application by (certificate + 10), injunction notice by (order + 30). */
  function dates(caseData, { law = "US" } = {}) {
    const v = state(caseData), ga = isGA(law), out = {};
    if (v.route === "injunction") { if (v.enteredOn) out.noticeBy = roll(addDays(v.enteredOn, 30)); return out; }
    if (ga && v.enteredOn) out.certificateBy = roll(addDays(v.enteredOn, 10));
    if (v.certifiedOn) out.petitionBy = roll(addDays(v.certifiedOn, 10));
    return out;
  }

  /** How the three certification questions come out: "strong", "weak" or "open". */
  function fit(caseData) {
    const a = state(caseData).answers, vals = Object.values(a);
    return vals.includes("no") ? "weak" : vals.every(x => x === "yes") ? "strong" : "open";
  }

  function warnings(caseData, { law = "US", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const v = state(caseData), ga = isGA(law), d = dates(caseData, { law }), out = [];
    if (!v.enteredOn) out.push("Enter the date the order was entered; the clocks run from it.");
    if (v.route === "injunction") {
      out.push(`An order granting or denying an injunction can be appealed now, without certification: file a notice of appeal${d.noticeBy ? ` by ${d.noticeBy}` : " within 30 days"} (${ga ? "O.C.G.A. §§ 5-6-34(a)(4), 5-6-38" : "28 U.S.C. § 1292(a)(1); FRAP 4(a)(1)"}). Use Appeal for the notice and record.`);
      out.push("This is information, not legal advice.");
      return out;
    }
    const f = fit(caseData);
    if (f === "weak") out.push("At least one answer is \"No\". Courts certify rarely, and only when all three are met; a fact dispute or an ordinary ruling usually waits for final judgment.");
    if (!v.question) out.push("Write the legal question in one sentence the appeals court could answer yes or no.");
    if (ga && d.certificateBy && !v.certifiedOn) out.push(d.certificateBy < today ? `The judge had to sign the certificate by ${d.certificateBy} (10 days after the order). Without it, this route is closed; ask about reconsideration or wait for final judgment.` : `In Georgia the judge must sign the certificate within 10 days of the order: by ${d.certificateBy}. Ask right away and give the judge a proposed certificate.`);
    if (!ga && !v.certifiedOn) out.push("Ask the judge promptly. There's no fixed deadline to ask, but a long delay is a reason to refuse; the judge has to state the certification in writing.");
    if (v.certifiedOn && !v.petitionFiledOn) out.push(d.petitionBy < today ? `The ${ga ? "application" : "petition"} was due ${d.petitionBy}. This deadline can't be extended.` : `File the ${ga ? "application with the appellate court" : "petition for permission to appeal with the court of appeals (FRAP 5)"} by ${d.petitionBy}: 10 days after the certificate. It can't be extended.`);
    out.push("The case usually keeps going in the trial court while the appeal court decides, unless a judge orders a stay.");
    out.push("This is information, not legal advice.");
    return out;
  }

  const P = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
  const reasons = v => QUESTIONS.filter(q => v.answers[q.key] === "yes").map(q => ({ controlling: "it presents a controlling question of law", difference: "there is substantial ground for difference of opinion on it", advance: "an immediate appeal may materially advance the ultimate termination of the litigation" }[q.key]));
  function certMotionHtml(caseData, { law = "US", party = "Plaintiff" } = {}) {
    const v = state(caseData), ga = isGA(law), why = reasons(v);
    const order = `the order ${v.title ? `"${esc(v.title)}" ` : ""}entered ${v.enteredOn ? esc(v.enteredOn) : "[date]"}`;
    const out = [P(`${esc(party)} asks the Court to certify ${order} for immediate review under ${ga ? "O.C.G.A. § 5-6-34(b)" : "28 U.S.C. § 1292(b)"}.`)];
    out.push(P(`1. The question: ${esc(v.question) || "[the legal question, stated so it can be answered yes or no]"}`));
    out.push(P(`2. ${ga ? "The order is of such importance to the case that immediate review should be had" : "Certification is warranted because"}${why.length ? `: ${why.join("; ")}` : " [explain each requirement]"}.`));
    out.push(P(`3. Deciding the question now would avoid the expense of proceedings that may prove unnecessary, and ${esc(party)} has moved promptly after the order.`));
    out.push(P(ga ? `${esc(party)} asks the Court to sign the attached certificate of immediate review within ten days of the order's entry.` : `${esc(party)} asks the Court to amend the order to state that it involves a controlling question of law as to which there is substantial ground for difference of opinion and that an immediate appeal may materially advance the ultimate termination of the litigation.`));
    return out.join("");
  }
  function certificateHtml(caseData, { law = "US" } = {}) {
    const v = state(caseData), ga = isGA(law);
    return ga ? P(`The Court certifies that the order ${v.title ? `"${esc(v.title)}" ` : ""}entered ${esc(v.enteredOn) || "[date]"} is of such importance to the case that immediate review should be had. O.C.G.A. § 5-6-34(b). SO ORDERED this ___ day of ________, 20__.`)
      : P(`The Court finds that its order ${v.title ? `"${esc(v.title)}" ` : ""}entered ${esc(v.enteredOn) || "[date]"} involves a controlling question of law as to which there is substantial ground for difference of opinion, and that an immediate appeal from the order may materially advance the ultimate termination of the litigation. 28 U.S.C. § 1292(b). SO ORDERED.`);
  }
  function petitionHtml(caseData, { law = "US", party = "Plaintiff" } = {}) {
    const v = state(caseData), ga = isGA(law), why = reasons(v);
    const out = [P(`${esc(party)} ${ga ? "applies under O.C.G.A. § 5-6-34(b) for leave to appeal" : "petitions under 28 U.S.C. § 1292(b) and Federal Rule of Appellate Procedure 5 for permission to appeal"} the trial court's order ${v.title ? `"${esc(v.title)}" ` : ""}entered ${esc(v.enteredOn) || "[date]"}, which the trial court certified for immediate review on ${esc(v.certifiedOn) || "[date]"}.`)];
    out.push(P(`QUESTION PRESENTED: ${esc(v.question) || "[the question]"}`));
    out.push(P("FACTS NECESSARY TO UNDERSTAND THE QUESTION: [A short statement of the facts and how the question arose, with record citations.]"));
    out.push(P(`REASONS THE APPEAL SHOULD BE ALLOWED: ${why.length ? why.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(". ") + "." : "[Why each requirement is met.]"} [Explain why the trial court's answer is likely wrong.]`));
    out.push(P(`RELIEF SOUGHT: ${esc(party)} asks the Court to ${ga ? "grant the application" : "permit the appeal"} and decide the question presented.`));
    out.push(P(`ATTACHED: the order, the ${ga ? "certificate of immediate review" : "certifying order"}, and ${ga ? "the parts of the record the Court needs to decide the application" : "any related opinion or memorandum"}.`));
    return out.join("");
  }

  function deadlineEntries(caseData, { law = "US" } = {}) {
    const raw = caseData && caseData.interlocutory;
    if (!raw || typeof raw !== "object") return [];
    const v = state(caseData), d = dates(caseData, { law }), ga = isGA(law), out = [];
    if (d.noticeBy) out.push({ id: "interloc-notice", type: "court", kind: "appeal", title: "Notice of appeal from the injunction order", due: d.noticeBy, rule: ga ? "O.C.G.A. § 5-6-38" : "FRAP 4(a)(1)",
      steps: ["File the notice of appeal (Appeal)."], servedOn: "", method: "", count: 1, done: !!v.petitionFiledOn });
    if (d.certificateBy && !v.certifiedOn && v.outcome !== "certDenied") out.push({ id: "interloc-cert", type: "court", kind: "motion", title: "Judge must sign the certificate of immediate review by", due: d.certificateBy, rule: "O.C.G.A. § 5-6-34(b)",
      steps: ["File the motion with a proposed certificate.", "Ask the judge's staff to have it signed in time."], servedOn: "", method: "", count: 1, done: false });
    if (d.petitionBy) out.push({ id: "interloc-petition", type: "court", kind: "appeal", title: ga ? "Application for interlocutory appeal" : "Petition for permission to appeal (§ 1292(b))", due: d.petitionBy, rule: ga ? "O.C.G.A. § 5-6-34(b)" : "28 U.S.C. § 1292(b); FRAP 5",
      steps: ["Attach the order and the certificate.", "File it with the appellate court and serve the other side."], servedOn: v.certifiedOn, method: "", count: 1, done: !!v.petitionFiledOn });
    return out;
  }

  return { ROUTES, ANSWERS, QUESTIONS, OUTCOMES, state, set, dates, fit, warnings, certMotionHtml, certificateHtml, petitionHtml, deadlineEntries };
});
