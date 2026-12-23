// Severance agreement review (#946). A severance agreement usually trades money for a release of claims. For workers 40
// and over, the Older Workers Benefit Protection Act (29 U.S.C. § 626(f)) makes a release of age claims valid only if
// it's written plainly, refers to the ADEA, advises seeing a lawyer, gives something beyond what's already owed, allows
// 21 days to consider (45 in a group layoff, with the ages and job titles of who was and wasn't picked) and 7 days to
// revoke after signing. This keeps the offer and its terms, computes those dates, lists what the release could cover
// from the case's other panels and what it can't take away, and drafts questions to the employer and a counter-proposal.
//
//   caseData.severance = { employer, givenOn, lastDay, signedOn, revokedOn, over40: yes|no|"", group: yes|no|"",
//     amount (cents), benefits, terms: { key: true }, owbpa: { key: true }, counters: [{ id, ask, why }], notes }
//
// Pure logic with no DOM code, shared by the browser (window.Severance) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Severance = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const cents = v => { if (v === "" || v == null) return 0; if (typeof v === "number") return Math.max(0, Math.round(v)); const n = Number(String(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN; };
  const money = c => `$${(Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const bool = v => v === true || v === "true";
  const YN = ["yes", "no"];
  const CONSIDER_DAYS = 21, GROUP_DAYS = 45, REVOKE_DAYS = 7;

  /** Terms often in a severance agreement, and what to know about each */
  const TERMS = {
    release: { label: "General release of claims", note: "Usually gives up claims you have up to the day you sign, known or not. It can't release claims that arise later." },
    nonDisparagement: { label: "Non-disparagement", note: "Ask that it be mutual, and that it name who on their side it binds. For non-supervisory employees, broad non-disparagement and confidentiality clauses can conflict with the National Labor Relations Act." },
    confidentiality: { label: "Confidentiality of the agreement", note: "Check that it lets you tell your spouse, tax preparer and lawyer, and talk to government agencies." },
    nonCompete: { label: "Non-compete", note: "Limited or banned in some states (California, Minnesota, North Dakota and Oklahoma ban most). Ask to drop or narrow it: time, place and the kind of work." },
    nonSolicit: { label: "Non-solicitation of customers or employees", note: "Ask for a short period and a clear list of who it covers." },
    noRehire: { label: "No-rehire clause", note: "Gives up applying again, sometimes to affiliates too. Ask to drop it if you might want to." },
    cooperation: { label: "Cooperation with litigation", note: "Ask to be paid for your time and expenses if they call on you." },
    returnProperty: { label: "Return of company property", note: "List what you have and agree on how to return it; keep a copy of anything that's yours (pay records, your own performance reviews)." },
    clawback: { label: "Repayment (clawback) if you breach", note: "Ask that it be limited to a material breach, with notice and a chance to fix it." },
    reference: { label: "Neutral or agreed reference", note: "Good to have: agree on the words and who answers reference calls." },
    unemployment: { label: "Employer won't contest unemployment", note: "Good to have in writing." }
  };
  /** What the Older Workers Benefit Protection Act requires for a valid release of age claims (29 U.S.C. § 626(f)(1)) */
  const OWBPA = {
    plain: "Written so the average employee can understand it",
    refersAdea: "Refers by name to the Age Discrimination in Employment Act (ADEA)",
    advisesLawyer: "Advises you in writing to consult a lawyer",
    extraPay: "Gives you something beyond what you're already owed (final pay, accrued vacation the law or policy requires)",
    groupList: "Group layoff: lists the job titles and ages of those picked and not picked in the group"
  };
  /** Other panels whose claims a general release could give up, and what to know */
  const RELATED = [
    { key: "wageClaim", open: "openWageClaim", label: "Unpaid wages and overtime", note: "Federal minimum wage and overtime claims generally can't be released by a private agreement without Department of Labor or court approval; state rules vary. Get unpaid wages paid separately, not traded for the release." },
    { key: "agencyCharge", open: "openAgencyCharge", label: "Job discrimination charge", note: "No agreement can stop you filing an EEOC charge or taking part in an investigation, but a release can give up money from it. Decide whether the offer is worth that." },
    { key: "medicalLeave", open: "openMedicalLeave", label: "Medical leave (FMLA)", note: "Past FMLA claims can be released in a severance agreement; future FMLA rights can't." },
    { key: "whistleblower", open: "openWhistleblower", label: "Whistleblower retaliation", note: "An agreement can't stop you reporting to a government agency, and some awards (such as SEC whistleblower awards) can't be waived. Retaliation claims for money can be released." },
    { key: "workersComp", open: "openWorkersComp", label: "Workers' comp claim", note: "Settling a workers' comp claim usually needs approval from the state workers' comp agency; a general release often can't do it alone. Ask that it be excluded." },
    { key: "misclassification", open: "openMisclassification", label: "Misclassified as a contractor", note: "Wage and benefit claims from misclassification could fall under a release; tax issues (unpaid employer payroll taxes) are between them and the IRS." },
    { key: "unemployment", open: "openUnemploymentAppeal", label: "Unemployment benefits", note: "You can't give up unemployment benefits by agreement. In some states severance pay delays or reduces benefits." }
  ];
  const CANT_WAIVE = [
    "Filing a charge with, or taking part in an investigation by, the EEOC, NLRB, OSHA, SEC or a state agency.",
    "Unemployment benefits, and workers' comp without the state agency's approval.",
    "Vested retirement and pension benefits (401(k), pension) and COBRA continuation rights.",
    "Claims that arise after you sign.",
    "The right to challenge whether an age-claim release meets the OWBPA."
  ];

  const has = v => (Array.isArray(v) ? v.length > 0 : v && typeof v === "object" ? Object.values(v).some(x => (Array.isArray(x) ? x.length : x !== "" && x != null && x !== false)) : false);

  function read(caseData) {
    const t = caseData && caseData.severance && typeof caseData.severance === "object" ? caseData.severance : {};
    const terms = t.terms && typeof t.terms === "object" ? t.terms : {}, ow = t.owbpa && typeof t.owbpa === "object" ? t.owbpa : {};
    const d = k => (ISO.test(str(t[k])) ? str(t[k]) : "");
    return {
      employer: str(t.employer), givenOn: d("givenOn"), lastDay: d("lastDay"), signedOn: d("signedOn"), revokedOn: d("revokedOn"),
      over40: YN.includes(t.over40) ? t.over40 : "", group: YN.includes(t.group) ? t.group : "",
      amount: Number(t.amount) > 0 ? Math.round(Number(t.amount)) : 0, benefits: str(t.benefits),
      terms: Object.fromEntries(Object.keys(TERMS).filter(k => bool(terms[k])).map(k => [k, true])),
      owbpa: Object.fromEntries(Object.keys(OWBPA).filter(k => bool(ow[k])).map(k => [k, true])),
      counters: (Array.isArray(t.counters) ? t.counters : []).filter(x => x && str(x.id) && str(x.ask)).map(x => ({ id: str(x.id), ask: str(x.ask), why: str(x.why) })),
      notes: str(t.notes)
    };
  }
  const save = (caseData, t) => { caseData.severance = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of ["givenOn", "lastDay", "signedOn", "revokedOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const k of ["over40", "group"]) if (k in f && str(f[k]) && !YN.includes(f[k])) return { error: `${k} is yes or no.` };
    if ("amount" in f && Number.isNaN(cents(f.amount))) return { error: "amount should be dollars." };
    if (f.terms && typeof f.terms === "object") for (const k of Object.keys(f.terms)) if (!TERMS[k]) return { error: `term is one of ${Object.keys(TERMS).join(", ")}.` };
    if (f.owbpa && typeof f.owbpa === "object") for (const k of Object.keys(f.owbpa)) if (!OWBPA[k]) return { error: `owbpa is one of ${Object.keys(OWBPA).join(", ")}.` };
    for (const k of ["employer", "benefits", "notes", "givenOn", "lastDay", "signedOn", "revokedOn", "over40", "group"]) if (k in f) t[k] = str(f[k]);
    if ("amount" in f) t.amount = cents(f.amount);
    for (const g of ["terms", "owbpa"]) if (f[g] && typeof f[g] === "object") for (const [k, v] of Object.entries(f[g])) { if (bool(v)) t[g][k] = true; else delete t[g][k]; }
    return { record: save(caseData, t) };
  }
  function addCounter(caseData, f = {}) {
    if (!str(f.ask)) return { error: "What do you want to ask for?" };
    const t = read(caseData), x = { id: `C${t.counters.reduce((m, c) => Math.max(m, Number(c.id.slice(1)) || 0), 0) + 1}`, ask: str(f.ask), why: str(f.why) };
    t.counters.push(x); save(caseData, t);
    return { counter: x };
  }
  function removeCounter(caseData, cid) {
    const t = read(caseData), n = t.counters.length;
    t.counters = t.counters.filter(x => x.id !== cid);
    if (t.counters.length === n) return { error: `No counter ${cid}.` };
    save(caseData, t);
    return { removed: cid };
  }

  /** Consideration and revocation dates (only when the worker is 40 or over) */
  function dates(caseData) {
    const t = read(caseData);
    if (t.over40 !== "yes") return { considerDays: 0, considerBy: "", revokeBy: "", effectiveOn: "" };
    const considerDays = t.group === "yes" ? GROUP_DAYS : CONSIDER_DAYS;
    const revokeBy = t.signedOn ? addDays(t.signedOn, REVOKE_DAYS) : "";
    return { considerDays, considerBy: t.givenOn ? addDays(t.givenOn, considerDays) : "", revokeBy, effectiveOn: revokeBy ? addDays(revokeBy, 1) : "" };
  }

  /** Claims the release could reach, from the case's other panels that have something in them */
  function releaseChecklist(caseData) {
    return RELATED.filter(r => caseData && has(caseData[r.key])).map(r => ({ key: r.key, open: r.open, label: r.label, note: r.note }));
  }

  /** Questions to ask the employer, from what's missing or in the agreement */
  function questions(caseData) {
    const t = read(caseData), q = [];
    if (!t.amount) q.push("How much is the severance payment, and how is it figured (weeks per year of service)?");
    q.push("When and how will it be paid (lump sum or salary continuation), and will taxes be withheld as wages?");
    q.push("Will my final paycheck, unused vacation or PTO, and any earned bonus or commission be paid whether or not I sign?");
    if (!t.benefits) q.push("What happens to my health insurance? Will you pay or subsidize COBRA premiums, and for how long?");
    q.push("What happens to stock options, restricted stock or other equity that hasn't vested?");
    if (!t.terms.unemployment) q.push("Will you contest my application for unemployment benefits?");
    if (!t.terms.reference) q.push("What will you tell prospective employers who call for a reference?");
    if (t.terms.nonCompete) q.push("What exactly does the non-compete cover (time, area, kind of work), and will you drop it?");
    if (t.terms.release) q.push("Which claims does the release cover, and are any excluded (workers' comp, vested benefits, claims that can't be waived)?");
    if (t.over40 === "yes" && t.group === "yes" && !t.owbpa.groupList) q.push("Please send the list of job titles and ages of the people selected and not selected in the group, which the OWBPA requires.");
    if (t.over40 === "yes") q.push(`Can I have more than ${t.group === "yes" ? GROUP_DAYS : CONSIDER_DAYS} days to consider it if I need them?`);
    return q;
  }

  /** Counter-proposal ideas from the terms (the user's own counters come first) */
  function suggestions(caseData) {
    const t = read(caseData), s = [];
    if (t.terms.nonDisparagement) s.push({ ask: "Make the non-disparagement clause mutual and name who on the company's side it binds.", why: "A one-way clause leaves you without protection." });
    if (t.terms.nonCompete) s.push({ ask: "Remove the non-compete, or limit it to a short time, a small area and my exact role.", why: "It can keep you from working in your field." });
    if (t.terms.noRehire) s.push({ ask: "Remove the no-rehire clause.", why: "It gives up future jobs with the company and sometimes its affiliates." });
    if (t.terms.clawback) s.push({ ask: "Limit repayment to a material breach, after written notice and a chance to fix it.", why: "A small slip shouldn't cost the whole payment." });
    if (!t.terms.reference) s.push({ ask: "Add an agreed neutral reference (dates and title) and who will give it.", why: "Protects your next job search." });
    if (!t.terms.unemployment) s.push({ ask: "Add that the company won't contest unemployment benefits.", why: "Avoids a fight over benefits you're entitled to apply for." });
    if (!t.benefits) s.push({ ask: "Add paid or subsidized COBRA premiums for the severance period.", why: "Health coverage is often the costliest gap." });
    if (releaseChecklist(caseData).length) s.push({ ask: "Raise the payment to reflect the claims the release would give up, or carve them out.", why: `The case has: ${releaseChecklist(caseData).map(r => r.label).join(", ")}.` });
    return s;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    if (!t.givenOn) out.push("Enter the date you got the agreement: the time to consider it runs from then.");
    if (t.over40 === "") out.push("Are you 40 or older? Then the OWBPA gives you time to consider and to revoke.");
    if (t.over40 === "yes") {
      if (d.considerBy && !t.signedOn) out.push(today > d.considerBy ? `The ${d.considerDays} days to consider ended ${d.considerBy}. Ask in writing whether the offer still stands before signing.` : `You have until ${d.considerBy} (${d.considerDays} days) to consider it. You don't have to sign sooner, and changes to the offer don't restart the time unless they're material.`);
      if (d.revokeBy && !t.revokedOn) out.push(today <= d.revokeBy ? `You can revoke in writing until ${d.revokeBy}; the agreement takes effect ${d.effectiveOn}. Send any revocation the way the agreement says, and keep proof.` : `The 7 days to revoke ended ${d.revokeBy}; the agreement took effect ${d.effectiveOn}.`);
      const missing = Object.keys(OWBPA).filter(k => !t.owbpa[k] && (k !== "groupList" || t.group === "yes"));
      if (missing.length) out.push(`For a valid release of age claims, the OWBPA also requires: ${missing.map(k => OWBPA[k].charAt(0).toLowerCase() + OWBPA[k].slice(1)).join("; ")}. Tick what the agreement has.`);
    }
    if (t.revokedOn) out.push(`Revoked ${t.revokedOn}: no payment is owed under the agreement, and the release doesn't apply.`);
    Object.keys(t.terms).forEach(k => out.push(`${TERMS[k].label}: ${TERMS[k].note}`));
    releaseChecklist(caseData).forEach(r => out.push(`${r.label} (in this case): ${r.note}`));
    out.push("A release can't take away: " + CANT_WAIVE.join(" "));
    out.push("Information, not legal advice. Many employment lawyers review severance agreements for a flat fee, and the agreement may say the company pays for it.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`Thank you,<br><br>${esc(name) || "[your name]"}`);
  function questionsHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData);
    return p(esc(longDate(date))) + p(`To: ${esc(t.employer) || "[employer]"}, Human Resources`)
      + p(`<strong>Re: Severance agreement${t.givenOn ? ` given to me on ${esc(longDate(t.givenOn))}` : ""}</strong>`)
      + p("Before I decide, please answer these questions in writing:")
      + `<ol>${questions(caseData).map(q => `<li>${esc(q)}</li>`).join("")}</ol>` + sign(name);
  }
  function counterHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData), list = t.counters.length ? t.counters : suggestions(caseData);
    return p(esc(longDate(date))) + p(`To: ${esc(t.employer) || "[employer]"}, Human Resources`)
      + p(`<strong>Re: Proposed changes to the severance agreement${t.givenOn ? ` dated ${esc(longDate(t.givenOn))}` : ""}</strong>`)
      + p(`Thank you for the offer${t.amount ? ` of ${esc(money(t.amount))}` : ""}. I'd like to sign an agreement that works for both of us, and ask for these changes:`)
      + `<ol>${list.map(c => `<li>${esc(c.ask)}${c.why ? ` <em>(${esc(c.why)})</em>` : ""}</li>`).join("")}</ol>`
      + p(`Please send a revised agreement.${t.over40 === "yes" ? " I understand that I keep the full time to consider it." : ""}`) + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    if (d.considerBy && !t.signedOn && d.considerBy >= today) out.push({ id: "sev-consider", type: "watch", kind: "severance", title: `Severance agreement: time to consider ends${t.employer ? ` (${t.employer})` : ""}`, due: d.considerBy, rule: `${d.considerDays} days to consider (29 U.S.C. § 626(f)(1)(F))`, steps: ["Decide, ask questions or propose changes before this date."], servedOn: t.givenOn, method: "", count: 1, done: false });
    if (d.revokeBy && !t.revokedOn && d.revokeBy >= today) out.push({ id: "sev-revoke", type: "filing", kind: "severance", title: `Last day to revoke the severance agreement${t.employer ? ` (${t.employer})` : ""}`, due: d.revokeBy, rule: "7 days after signing (29 U.S.C. § 626(f)(1)(G))", steps: ["To revoke, send it in writing the way the agreement says, and keep proof."], servedOn: t.signedOn, method: "", count: 1, done: false });
    return out;
  }

  return { TERMS, OWBPA, RELATED, CANT_WAIVE, CONSIDER_DAYS, GROUP_DAYS, REVOKE_DAYS, read, set, addCounter, removeCounter, dates, releaseChecklist, questions, suggestions, warnings, questionsHtml, counterHtml, deadlineEntries, money };
});
