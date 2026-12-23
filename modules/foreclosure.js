// Mortgage foreclosure (#852). A homeowner behind on the mortgage or facing a sale date: the servicer, the missed
// payments, the foreclosure notice and sale date, a loss mitigation application and its answer, and letters to the
// servicer (notice of error, request for information). Counts the federal servicing dates in 12 C.F.R. § 1024.41.
// Kept as:
//
//   caseData.foreclosure = { state, servicer, loanNumber, address, notes, amountBehind, monthlyPayment,
//     firstMissedOn, noticeOn, saleOn, applicationSentOn, applicationCompleteOn, ackOn, decisionOn,
//     decision: pending|offered|denied, appealedOn, counselorOn, servedOn,
//     letters: [{ id, kind: error|info, about, sentOn, ackOn, answeredOn }] }
//
// Pure logic with no DOM code, shared by the browser (window.Foreclosure) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Foreclosure = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addBusinessDays = (d, n) => { let t = ms(d), left = n; while (left > 0) { t += 86400000; const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) left--; } return new Date(t).toISOString().slice(0, 10); };
  const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const cents = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);

  // How foreclosure usually runs; the notice and any court papers control. Starting points only.
  const STATES = {
    GA: { name: "Georgia", process: "Usually non-judicial: a notice of sale at least 30 days before, published once a week for 4 weeks; sales are on the first Tuesday of the month (O.C.G.A. § 44-14-162.2)." },
    FL: { name: "Florida", process: "Judicial: the lender files a lawsuit. Answer the summons within 20 days of being served, or a default can be entered (Fla. R. Civ. P. 1.140)." },
    TX: { name: "Texas", process: "Usually non-judicial: notice of default with 20 days to cure, then a notice of sale at least 21 days before; sales are on the first Tuesday of the month (Tex. Prop. Code § 51.002)." },
    CA: { name: "California", process: "Usually non-judicial: a notice of default, at least 3 months, then a notice of sale at least 20 days before the sale (Cal. Civ. Code § 2924)." },
    NC: { name: "North Carolina", process: "Power of sale with a hearing before the clerk of superior court; you get notice of the hearing and can appear (N.C. Gen. Stat. § 45-21.16)." },
    US: { name: "Another state", process: "States use either a court case (judicial) or a notice-and-sale process (non-judicial). The notice you got says which; if you are served with a lawsuit, answer it by the deadline on the summons." }
  };
  const DECISIONS = { pending: "No decision yet", offered: "Offered an option", denied: "Denied" };
  const LETTERS = { error: "Notice of error (12 C.F.R. § 1024.35)", info: "Request for information (12 C.F.R. § 1024.36)" };
  const OPTIONS = [
    ["Reinstatement", "Pay everything that's past due at once to bring the loan current."],
    ["Repayment plan", "Pay the regular payment plus part of what's behind each month."],
    ["Forbearance", "Pause or lower payments for a time, then make them up."],
    ["Loan modification", "Change the loan's terms (rate, length, balance) to lower the payment."],
    ["Partial claim", "For FHA, VA and some other loans: a second, no-interest lien covers what's behind."],
    ["Short sale or deed in lieu", "Sell or hand over the home and leave without a foreclosure on the record; ask whether any balance is forgiven."]
  ];
  const TEXT = ["servicer", "loanNumber", "address", "notes"];
  const MONEY = ["amountBehind", "monthlyPayment"];
  const DATES = ["firstMissedOn", "noticeOn", "saleOn", "applicationSentOn", "applicationCompleteOn", "ackOn", "decisionOn", "appealedOn", "counselorOn", "servedOn"];

  function read(caseData) {
    const t = caseData && caseData.foreclosure && typeof caseData.foreclosure === "object" ? caseData.foreclosure : {};
    const out = { state: STATES[t.state] ? t.state : "", decision: DECISIONS[t.decision] ? t.decision : "",
      letters: (Array.isArray(t.letters) ? t.letters : []).filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), kind: LETTERS[x.kind] ? x.kind : "error", about: str(x.about),
        sentOn: ISO.test(str(x.sentOn)) ? str(x.sentOn) : "", ackOn: ISO.test(str(x.ackOn)) ? str(x.ackOn) : "", answeredOn: ISO.test(str(x.answeredOn)) ? str(x.answeredOn) : "" })) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    MONEY.forEach(k => { out[k] = cents(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const store = c => { if (!c.foreclosure || typeof c.foreclosure !== "object") c.foreclosure = {}; return c.foreclosure; };
  function set(caseData, f = {}) {
    if (f.state && !STATES[f.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    if (f.decision && !DECISIONS[f.decision]) return { error: `Decision is one of: ${Object.keys(DECISIONS).join(", ")}.` };
    for (const k of DATES) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    const t = store(caseData);
    for (const k of TEXT.concat(MONEY, DATES, ["state", "decision"])) if (f[k] !== undefined) t[k] = str(f[k]);
    return { record: read(caseData) };
  }
  function addLetter(caseData, f = {}) {
    if (f.kind && !LETTERS[f.kind]) return { error: `Kind is one of: ${Object.keys(LETTERS).join(", ")}.` };
    if (!str(f.about)) return { error: "Say what the error is or what you're asking for." };
    for (const k of ["sentOn", "ackOn", "answeredOn"]) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    const t = store(caseData); if (!Array.isArray(t.letters)) t.letters = [];
    const x = { id: id(), kind: f.kind || "error", about: str(f.about), sentOn: str(f.sentOn), ackOn: str(f.ackOn), answeredOn: str(f.answeredOn) };
    t.letters.push(x);
    return { letter: x };
  }
  function updateLetter(caseData, lid, f = {}) {
    const x = (store(caseData).letters || []).find(l => l && l.id === lid);
    if (!x) return { error: "No such letter." };
    for (const k of ["sentOn", "ackOn", "answeredOn"]) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const k of ["about", "sentOn", "ackOn", "answeredOn"]) if (f[k] !== undefined) x[k] = str(f[k]);
    return { letter: x };
  }
  function removeLetter(caseData, lid) {
    const t = store(caseData), n = (t.letters || []).length;
    t.letters = (t.letters || []).filter(x => x && x.id !== lid);
    return t.letters.length < n ? { ok: true } : { error: "No such letter." };
  }

  // 12 C.F.R. § 1024.41: dates counted from the sale and the application
  function dates(caseData) {
    const t = read(caseData), complete = t.applicationCompleteOn;
    const daysBeforeSale = d => (t.saleOn && d ? daysBetween(d, t.saleOn) : null);
    const before = daysBeforeSale(complete);
    return {
      firstFilingAfter: t.firstMissedOn ? addDays(t.firstMissedOn, 121) : "",             // more than 120 days delinquent
      protectedBy: t.saleOn ? addDays(t.saleOn, -38) : "",                                    // complete application more than 37 days before a sale
      ackBy: t.applicationSentOn && (!t.saleOn || daysBeforeSale(t.applicationSentOn) >= 45) ? addBusinessDays(t.applicationSentOn, 5) : "",
      decisionBy: complete && (before == null || before > 37) ? addDays(complete, 30) : "",
      appealBy: t.decision === "denied" && t.decisionOn && (before == null || before >= 90) ? addDays(t.decisionOn, 14) : "",
      acceptBy: t.decision === "offered" && t.decisionOn ? addDays(t.decisionOn, before == null || before >= 90 ? 14 : 7) : "",
      saleProtected: !!(complete && before != null && before > 37)
    };
  }
  function letterDates(letter) {
    return { ackBy: letter.sentOn ? addBusinessDays(letter.sentOn, 5) : "", answerBy: letter.sentOn ? addBusinessDays(letter.sentOn, 30) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), w = [];
    const toSale = t.saleOn ? daysBetween(today, t.saleOn) : null;
    if (toSale != null && toSale >= 0 && !d.saleProtected) {
      w.push(toSale > 37 ? `A complete loss mitigation application received by ${longDate(d.protectedBy)} (more than 37 days before the sale) means the sale can't go forward while it is decided. Send it as soon as you can and get written proof the servicer received it.`
        : `The sale is ${toSale} day${toSale === 1 ? "" : "s"} away, too close for an application to stop it under the federal rule. Call a HUD-approved housing counselor (1-800-569-4287) and legal aid today; people in this spot often ask about emergency court options.`);
    }
    if (t.firstMissedOn && today < d.firstFilingAfter) w.push(`The servicer can't make the first foreclosure filing until the loan is more than 120 days late (after ${longDate(d.firstFilingAfter)}, 12 C.F.R. § 1024.41(f)). A complete application sent before then also delays the filing while it is decided.`);
    if (t.applicationSentOn && !t.applicationCompleteOn) w.push("Ask the servicer in writing what's still missing from the application, and send it by the date in their acknowledgment notice. Keep copies of everything and how you sent it.");
    if (t.decision === "denied") w.push(`A denial notice must give the specific reasons for each option denied. ${d.appealBy ? `Appeal by ${longDate(d.appealBy)} (14 days).` : "An appeal is available when the complete application came in 90 or more days before a sale."}`);
    if (t.decision === "offered" && d.acceptBy) w.push(`Answer the offer by ${longDate(d.acceptBy)}; not answering can count as turning it down.`);
    if (t.servedOn) w.push("You were served with court papers. Answer by the deadline on the summons, even while an application is pending; missing it can lead to a default judgment.");
    if (!t.counselorOn) w.push("HUD-approved housing counselors help for free with applications and talking to the servicer (1-800-569-4287 or hud.gov). Never pay anyone upfront to get a modification; that is illegal under federal rules (Regulation O).");
    t.letters.forEach(l => { const ld = letterDates(l); if (l.sentOn && !l.answeredOn && ld.answerBy < today) w.push(`The servicer's answer to your ${l.kind === "error" ? "notice of error" : "request for information"} (${l.about}) was due ${longDate(ld.answerBy)}.`); });
    if (t.state) w.push(STATES[t.state].process);
    return w;
  }

  const head = (t, today) => `<p>${esc(longDate(today))}</p><p>${esc(t.servicer) || "[servicer]"}<br>[address for notices of error and requests for information, from the monthly statement or website]</p><p>Re: Loan number ${esc(t.loanNumber) || "[number]"}${t.address ? `, property at ${esc(t.address)}` : ""}</p>`;
  const sig = name => `<p>Sincerely,</p><p style="margin-top:36px;">${esc(name) || "____________________"}</p>`;
  function applicationCoverHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return `${head(t, today)}<p><strong>Loss mitigation application</strong></p>
<p>Enclosed is my application for help keeping my home${t.saleOn ? `. A foreclosure sale is scheduled for ${esc(longDate(t.saleOn))}` : ""}. Please review me for all available options, including a repayment plan, forbearance, loan modification and a partial claim if my loan type allows it.</p>
<p>Under 12 C.F.R. § 1024.41(b), please acknowledge receipt in writing within 5 business days and tell me if anything is missing and by when to send it.</p>
<p>Enclosed:</p><ul><li>Your application form (or Uniform Borrower Assistance Form 710)</li><li>Hardship letter</li><li>Pay stubs for the last 30 to 60 days, or proof of other income (benefits letters, profit and loss statement)</li><li>Last 2 years of tax returns, or IRS Form 4506-C</li><li>Last 2 months of bank statements, all pages</li><li>Any other documents your form lists</li></ul>${sig(name)}`;
  }
  function noticeOfErrorHtml(caseData, lid, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), l = t.letters.find(x => x.id === lid) || t.letters.find(x => x.kind === "error") || { about: "" };
    return `${head(t, today)}<p><strong>Notice of error under 12 C.F.R. § 1024.35</strong></p>
<p>I believe the following error occurred on my account: ${esc(l.about) || "[describe the error: a payment not credited, a wrong fee, a foreclosure step taken while my application was pending]"}.</p>
<p>Please correct it, or tell me in writing why you believe no error occurred, and send me copies of the documents you relied on. Please acknowledge this notice within 5 business days and respond within 30 business days.</p>${sig(name)}`;
  }
  function requestInfoHtml(caseData, lid, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), l = t.letters.find(x => x.id === lid) || t.letters.find(x => x.kind === "info") || { about: "" };
    return `${head(t, today)}<p><strong>Request for information under 12 C.F.R. § 1024.36</strong></p>
<p>Please send me the following information about my loan: ${esc(l.about) || "[for example: a full payment history, an itemized list of fees and charges, the name and address of the owner of the loan, copies of property inspection reports]"}.</p>
<p>Please acknowledge this request within 5 business days and respond within 30 business days (10 business days for the identity of the owner of the loan).</p>${sig(name)}`;
  }
  function appealHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return `${head(t, today)}<p><strong>Appeal of loan modification denial (12 C.F.R. § 1024.41(h))</strong></p>
<p>I appeal the denial dated ${esc(longDate(t.decisionOn)) || "[date]"} of my loss mitigation application${t.applicationCompleteOn ? `, which was complete on ${esc(longDate(t.applicationCompleteOn))}` : ""}.</p>
<p>The denial is wrong because: [for example: the income used was wrong, a document was overlooked, the net present value inputs were wrong]. Enclosed are documents supporting this appeal.</p>
<p>Please have the appeal decided by different personnel than those who made the first decision, and send me the decision in writing within 30 days.</p>${sig(name)}`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "foreclosure", title, due, rule, steps: [], servedOn: "", method: "", count: 1, done: false }); };
    if (!t.applicationCompleteOn) push("fcl-protect", "Complete loss mitigation application due (to stop the sale)", d.protectedBy, "12 C.F.R. § 1024.41(g): more than 37 days before the sale");
    push("fcl-ack", "Servicer should acknowledge the application", t.ackOn ? "" : d.ackBy, "12 C.F.R. § 1024.41(b)(2)(B): 5 business days");
    push("fcl-decision", "Servicer's decision due", t.decision && t.decision !== "pending" ? "" : d.decisionBy, "12 C.F.R. § 1024.41(c)(1): 30 days from a complete application");
    if (!t.appealedOn) push("fcl-appeal", "Appeal the modification denial", d.appealBy, "12 C.F.R. § 1024.41(h): 14 days");
    push("fcl-accept", "Answer the servicer's offer", d.acceptBy, "12 C.F.R. § 1024.41(e)");
    push("fcl-sale", "Foreclosure sale date", t.saleOn, "From the notice of sale");
    t.letters.forEach(l => { if (!l.answeredOn) push(`fcl-letter-${l.id}`, `Servicer's answer due: ${l.about}`, letterDates(l).answerBy, l.kind === "error" ? "12 C.F.R. § 1024.35(e): 30 business days" : "12 C.F.R. § 1024.36(d): 30 business days"); });
    return out;
  }

  return { STATES, DECISIONS, LETTERS, OPTIONS, read, set, addLetter, updateLetter, removeLetter, dates, letterDates, warnings, applicationCoverHtml, noticeOfErrorHtml, requestInfoHtml, appealHtml, deadlineEntries, money };
});
