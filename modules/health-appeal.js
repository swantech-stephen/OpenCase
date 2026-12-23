// Health insurance denial (#860). A health plan denied a treatment, a drug or a claim: the plan and its kind, what
// was denied and why, the internal appeal, the plan's answer time, and the next step (external review, a state fair
// hearing for Medicaid managed care, or independent review for Medicare Advantage). Counts the windows from the
// federal rules for each kind of plan; the denial letter controls when it gives a longer time. Drafts a request for
// the claim file, the appeal, a request to expedite and an external review request. Kept as:
//
//   caseData.healthAppeal = { planKind: employer|marketplace|medicaid|medicareAdvantage, request: preService|claim|drug,
//     plan, memberId, item, reason, provider, urgent, denialOn, fileAskedOn, doctorLetterOn, internalFiledOn,
//     internalDecisionOn, internalResult: ""|approved|denied, externalFiledOn, externalResult: ""|approved|denied, notes }
//
// Pure logic with no DOM code, shared by the browser (window.HealthAppeal) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HealthAppeal = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addMonths = (d, n) => {
    const [y, m, day] = d.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1));
    const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
  };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");

  // appealDays: days from the denial to ask the plan again. answer: days the plan has to decide, by request kind
  // (urgent is the expedited time). next: what comes after the plan says no again.
  const PLANS = {
    employer: { label: "Through a job", appealDays: 180, cite: "29 C.F.R. § 2560.503-1; 45 C.F.R. § 147.136",
      answer: { preService: 30, claim: 60, drug: 30, urgent: 3 }, next: "external", nextMonths: 4,
      note: "A self-funded job plan is governed by ERISA: if the appeals fail, a court usually decides only on the record from the appeal, so put every document and letter in the appeal." },
    marketplace: { label: "Marketplace (healthcare.gov or a state exchange) or other individual plan", appealDays: 180, cite: "45 C.F.R. § 147.136",
      answer: { preService: 30, claim: 60, drug: 3, urgent: 3 }, next: "external", nextMonths: 4,
      note: "For a drug not on the plan's list, ask for an exception: the plan must answer in 72 hours, or 24 hours if urgent (45 C.F.R. § 156.122(c))." },
    medicaid: { label: "Medicaid managed care plan", appealDays: 60, cite: "42 C.F.R. § 438.402",
      answer: { preService: 30, claim: 30, drug: 30, urgent: 3 }, next: "hearing", nextDays: 120,
      note: "If you were already getting the service and the plan is cutting it, ask for the appeal within 10 days of the notice to keep it going while you appeal (42 C.F.R. § 438.420)." },
    medicareAdvantage: { label: "Medicare Advantage or Part D", appealDays: 65, cite: "42 C.F.R. § 422.582; § 423.582",
      answer: { preService: 30, claim: 60, drug: 7, urgent: 3 }, next: "ire",
      note: "If the plan says no again on a medical service, it must send the case to an independent review entity on its own. For a Part D drug, you ask for that review yourself." }
  };
  const REQUESTS = { preService: "Care I haven't had yet (prior approval)", claim: "A bill for care I already had", drug: "A prescription drug" };
  const RESULTS = { approved: "Approved", denied: "Denied again" };
  const TEXT = ["plan", "memberId", "item", "reason", "provider", "notes"];
  const DATES = ["denialOn", "fileAskedOn", "doctorLetterOn", "internalFiledOn", "internalDecisionOn", "externalFiledOn"];

  function read(caseData) {
    const t = caseData && caseData.healthAppeal && typeof caseData.healthAppeal === "object" ? caseData.healthAppeal : {};
    const out = { planKind: PLANS[t.planKind] ? t.planKind : "", request: REQUESTS[t.request] ? t.request : "", urgent: t.urgent === true,
      internalResult: RESULTS[t.internalResult] ? t.internalResult : "", externalResult: RESULTS[t.externalResult] ? t.externalResult : "" };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("planKind" in f && str(f.planKind) && !PLANS[f.planKind]) return { error: `Plan kind is one of: ${Object.keys(PLANS).join(", ")}.` };
    if ("request" in f && str(f.request) && !REQUESTS[f.request]) return { error: `Request is one of: ${Object.keys(REQUESTS).join(", ")}.` };
    for (const k of ["internalResult", "externalResult"]) if (k in f && str(f[k]) && !RESULTS[f[k]]) return { error: `${k} is approved or denied.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 3000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    ["planKind", "request", "internalResult", "externalResult"].forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("urgent" in f) t.urgent = f.urgent === true || f.urgent === "true" || f.urgent === "on";
    caseData.healthAppeal = t;
    return { record: t };
  }

  function dates(caseData) {
    const t = read(caseData), P = PLANS[t.planKind], out = { appealBy: "", answerBy: "", answerDays: null, nextBy: "", next: P ? P.next : "", keepServiceBy: "" };
    if (!P) return out;
    if (t.denialOn) out.appealBy = addDays(t.denialOn, P.appealDays);
    if (t.denialOn && t.planKind === "medicaid") out.keepServiceBy = addDays(t.denialOn, 10);
    if (t.internalFiledOn && !t.internalDecisionOn) { out.answerDays = t.urgent ? P.answer.urgent : P.answer[t.request || "preService"]; out.answerBy = addDays(t.internalFiledOn, out.answerDays); }
    if (t.internalResult === "denied" && t.internalDecisionOn) {
      if (P.next === "external") out.nextBy = addMonths(t.internalDecisionOn, P.nextMonths);
      else if (P.next === "hearing") out.nextBy = addDays(t.internalDecisionOn, P.nextDays);
      else if (P.next === "ire" && t.request === "drug") out.nextBy = addDays(t.internalDecisionOn, 60);
    }
    return out;
  }

  const NEXT = { external: "external review by an independent reviewer", hearing: "a state fair hearing", ire: "independent review" };

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), P = PLANS[t.planKind], out = [];
    if (!P) out.push("Pick what kind of plan it is; the time limits and next steps depend on it. The denial letter and your plan's booklet say which.");
    if (!t.denialOn) out.push("Enter the date on the denial letter; the time to appeal counts from it.");
    if (P && d.appealBy && !t.internalFiledOn) out.push(d.appealBy < today ? `The usual time to appeal (${P.appealDays} days, ${P.cite}) ended ${d.appealBy}. Check the letter for a longer time, and ask the plan anyway; some accept late appeals for good cause.` : `Appeal by ${d.appealBy} (${P.appealDays} days from the denial, ${P.cite}).`);
    if (t.urgent) out.push(t.planKind === "employer" || t.planKind === "marketplace" ? "When waiting could seriously harm your health, ask for an expedited appeal; you can ask for expedited external review at the same time. Have your doctor say in writing that it is urgent." : "When waiting could seriously harm your health, ask for a fast (expedited) appeal; the plan must answer in about 72 hours. Have your doctor say it is urgent.");
    if (d.keepServiceBy && !t.internalFiledOn && d.keepServiceBy >= today) out.push(`To keep a service you were already getting during the appeal, ask by ${d.keepServiceBy} and say you want it continued.`);
    if (!t.fileAskedOn) out.push("Ask for the claim file and the rules (criteria) the plan used. You have a right to them for free.");
    if (!t.doctorLetterOn) out.push("A letter from your doctor explaining why the care is medically necessary, answering the plan's stated reason, is often what wins an appeal.");
    if (d.answerBy) out.push(d.answerBy < today ? `The plan's time to decide (${d.answerDays} days) ended ${d.answerBy}. Call and ask for the decision in writing; if it still doesn't decide, you may be able to go to the next step.` : `The plan should decide by ${d.answerBy}.`);
    if (t.internalResult === "denied" && P) out.push(d.nextBy ? `Next: ${NEXT[P.next]}, by ${d.nextBy}.` : `Next: ${NEXT[P.next]}. The plan must send the case on its own; ask it to confirm it did.`);
    if (P) out.push(P.note);
    out.push("You can also complain to your state's insurance department (or the Medicaid agency or Medicare). Information, not legal advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const head = (t, today, re) => p(esc(longDate(today))) + p(`${esc(t.plan || "[Health plan name]")}<br>Appeals Department`) +
    p(`<strong>Re: ${re}<br>Member: [Your name]${t.memberId ? `, ID ${esc(t.memberId)}` : ""}${t.denialOn ? `<br>Denial dated ${esc(longDate(t.denialOn))}` : ""}</strong>`);
  const sign = name => p("Sincerely,") + p(`${esc(name || "[Your name]")}<br>[Address]<br>[Phone]`);
  const what = t => `${esc(t.item || "[the service, drug or claim]")}${t.provider ? ` from ${esc(t.provider)}` : ""}`;

  function fileRequestHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today, "Request for the claim file and criteria") +
      p(`Your plan denied ${what(t)}. Please send me, free of charge, copies of all documents, records and other information relevant to this claim, including the clinical criteria, guidelines or rules you relied on, the names and qualifications of any medical reviewers, and any notes of the review.`) +
      p("Please send them promptly so I can prepare my appeal within the time allowed.") + sign(name);
  }

  function appealHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), P = PLANS[t.planKind];
    return head(t, today, `${t.urgent ? "EXPEDITED " : ""}Appeal of denial`) +
      p(`I appeal your decision denying ${what(t)}.${t.reason ? ` The reason given was: "${esc(t.reason)}."` : ""}`) +
      p("This decision is wrong because [explain in plain words why the care is needed, why the stated reason doesn't apply, and what other treatment was tried]. My doctor's letter explaining why it is medically necessary is enclosed.") +
      (t.urgent ? p("Waiting for a standard decision could seriously jeopardize my life, health or ability to regain maximum function. Please decide this appeal on an expedited basis, within 72 hours.") : "") +
      p(`Please consider all of the enclosed records${P ? ` and decide within the time required (${esc(P.cite)})` : ""}. If you deny this appeal, please explain the specific reasons and tell me how to ask for the next level of review.`) +
      p("Enclosures: denial letter; doctor's letter; medical records; [other]") + sign(name);
  }

  function externalReviewHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), P = PLANS[t.planKind], d = dates(caseData);
    const label = P && P.next === "hearing" ? "Request for a state fair hearing" : P && P.next === "ire" ? "Request for independent review" : "Request for external review";
    return p(esc(longDate(today))) + p(`<strong>${label}</strong>`) +
      p(`Plan: ${esc(t.plan || "[plan]")}${t.memberId ? `, member ID ${esc(t.memberId)}` : ""}. Denied: ${what(t)}.${t.internalDecisionOn ? ` Final denial of my appeal dated ${esc(longDate(t.internalDecisionOn))}.` : ""}`) +
      p("I ask for an independent review of this denial. The care is medically necessary for the reasons in my doctor's enclosed letter, and the plan's reason does not apply because [explain].") +
      (t.urgent ? p("This is urgent: waiting could seriously jeopardize my health. Please handle it on an expedited basis.") : "") +
      (d.nextBy ? p(`This request is made before ${esc(longDate(d.nextBy))}.`) : "") +
      p("Enclosures: the plan's final denial; my appeal; doctor's letter; medical records") + sign(name) +
      p("<em>Use the form the denial letter names (the plan's, the state's, or the federal external review process) and send it where the letter says.</em>");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), P = PLANS[t.planKind], out = [];
    const push = (eid, title, due, rule) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "health-appeal", title, due, rule, steps: [], servedOn: "", method: "", count: 1, done: false }); };
    if (!P) return out;
    if (!t.internalFiledOn) push("hap-appeal", "Appeal the health plan's denial", d.appealBy, `${P.appealDays} days from the denial (${P.cite})`);
    if (!t.internalFiledOn) push("hap-continue", "Ask to keep the service during the Medicaid appeal", d.keepServiceBy, "42 C.F.R. § 438.420: 10 days");
    push("hap-answer", "Health plan's decision on the appeal due", d.answerBy, `${d.answerDays} days from the appeal`);
    if (!t.externalFiledOn) push("hap-next", `Ask for ${NEXT[P.next]}`, d.nextBy, P.next === "external" ? "4 months from the final denial (45 C.F.R. § 147.136(d))" : P.next === "hearing" ? "120 days from the plan's decision (42 C.F.R. § 438.408(f))" : "60 days from the plan's decision");
    return out;
  }

  return { PLANS, REQUESTS, RESULTS, read, set, dates, warnings, fileRequestHtml, appealHtml, externalReviewHtml, deadlineEntries };
});
