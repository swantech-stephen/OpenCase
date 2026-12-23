// Remove PMI on a mortgage (#1009): under the Homeowners Protection Act (12 U.S.C. 4901 and after) private mortgage
// insurance on a conventional loan can be cancelled on written request once the balance reaches 80 percent of the
// original value (with a good payment history), ends automatically when the balance is scheduled to reach 78 percent
// (if current), and must end at the midpoint of the loan term; unearned premiums are refunded within 45 days. Keeps
// the loan (original value and balance, rate, term, closing date), the current balance, the monthly PMI, late payments,
// any appraisal, the request and the date PMI stopped, documents (exhibits), and computes the schedule dates, the
// current loan-to-value and PMI paid after it should have ended. Drafts a cancellation request, a follow-up and a CFPB
// complaint. FHA mortgage insurance follows different rules and is flagged.
//
//   caseData.pmiRemoval = { servicer, loan, state, loanType, closedOn, originalValue, originalBalance, rate, termMonths,
//     currentBalance, balanceOn, pmiMonthly, late30, late60, appraisedValue, appraisedOn, requestedOn, endedOn, docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.PmiRemoval) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PmiRemoval = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const addMonths = (d, n) => { const x = new Date(`${d.slice(0, 7)}-01T12:00:00Z`); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
  const monthsBetween = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const count = v => (Number.isInteger(v) && v >= 0 ? v : 0);

  const TYPES = { conventional: "Conventional (private mortgage insurance)", fha: "FHA (mortgage insurance premium)", other: "Other or not sure" };
  const REQUEST_LTV = 0.8, AUTO_LTV = 0.78, REFUND_DAYS = 45;
  const DATES = ["closedOn", "balanceOn", "appraisedOn", "requestedOn", "endedOn"];
  const MONEY = ["originalValue", "originalBalance", "currentBalance", "pmiMonthly", "appraisedValue"];
  const TEXT = ["servicer", "loan", "state"];
  const TAG = "pmi-removal";

  function read(caseData) {
    const t = caseData && caseData.pmiRemoval && typeof caseData.pmiRemoval === "object" ? caseData.pmiRemoval : {};
    const out = { loanType: TYPES[t.loanType] ? t.loanType : "conventional", rate: typeof t.rate === "number" && t.rate >= 0 && t.rate < 30 ? t.rate : 0,
      termMonths: Number.isInteger(t.termMonths) && t.termMonths > 0 ? t.termMonths : 360, late30: count(t.late30), late60: count(t.late60), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); }); MONEY.forEach(k => { out[k] = stored(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.pmiRemoval = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("loanType" in f && str(f.loanType) && !TYPES[f.loanType]) return { error: `loanType is one of ${Object.keys(TYPES).join(", ")}.` };
    if ("rate" in f && str(f.rate) !== "") { const n = Number(str(f.rate).replace("%", "")); if (!Number.isFinite(n) || n < 0 || n >= 30) return { error: "rate is the yearly interest rate in percent, like 6.5." }; t.rate = n; }
    if ("termMonths" in f && str(f.termMonths) !== "") { const n = Number(f.termMonths); if (!Number.isInteger(n) || n < 12 || n > 480) return { error: "termMonths is the loan term in months, like 360." }; t.termMonths = n; }
    for (const k of ["late30", "late60"]) if (k in f) { const n = Number(str(f[k]) || 0); if (!Number.isInteger(n) || n < 0 || n > 99) return { error: `${k} is a count of late payments.` }; t[k] = n; }
    for (const k of [...TEXT, ...DATES]) if (k in f) t[k] = str(f[k]);
    if ("loanType" in f) t.loanType = str(f.loanType) || "conventional";
    for (const k of MONEY) if (k in f) t[k] = dollars(f[k]);
    return { record: save(caseData, t) };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  /** Monthly principal and interest, and the scheduled balance after n payments */
  function schedule(t) {
    const r = t.rate / 1200, n = t.termMonths, B = t.originalBalance;
    const pay = r ? (B * r) / (1 - Math.pow(1 + r, -n)) : B / n;
    const balanceAfter = k => (r ? B * Math.pow(1 + r, k) - pay * ((Math.pow(1 + r, k) - 1) / r) : B - pay * k);
    const firstBelow = ratio => { const target = t.originalValue * ratio; if (B <= target) return 0; for (let k = 1; k <= n; k++) if (balanceAfter(k) <= target) return k; return n; };
    return { pay: Math.round(pay), balanceAfter, firstBelow };
  }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), ready = t.originalValue > 0 && t.originalBalance > 0 && !!t.closedOn;
    const out = { ready, ltv: 0, appraisedLtv: 0, requestOn: "", autoOn: "", midOn: "", endBy: "", canRequest: false, goodHistory: t.late30 === 0 && t.late60 === 0, overMonths: 0, overpaid: 0, refundBy: "", pay: 0 };
    if (t.currentBalance && t.originalValue) out.ltv = t.currentBalance / t.originalValue;
    if (t.currentBalance && t.appraisedValue) out.appraisedLtv = t.currentBalance / t.appraisedValue;
    if (t.endedOn) out.refundBy = addDays(t.endedOn, REFUND_DAYS);
    if (!ready) return out;
    const S = schedule(t), first = addMonths(t.closedOn, 1);
    out.pay = S.pay;
    out.requestOn = addMonths(first, Math.max(0, S.firstBelow(REQUEST_LTV) - 1));
    out.autoOn = addMonths(first, Math.max(0, S.firstBelow(AUTO_LTV) - 1));
    out.midOn = addMonths(first, Math.ceil(t.termMonths / 2) - 1);
    out.endBy = out.autoOn < out.midOn ? out.autoOn : out.midOn;
    out.canRequest = out.goodHistory && ((t.currentBalance && out.ltv <= REQUEST_LTV) || today >= out.requestOn);
    if (t.loanType === "conventional" && t.pmiMonthly && today > out.endBy) {
      const stop = t.endedOn && t.endedOn < today ? t.endedOn : today;
      out.overMonths = Math.max(0, monthsBetween(out.endBy, stop));
      out.overpaid = out.overMonths * t.pmiMonthly;
    }
    return out;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (t.loanType === "fha") out.push("FHA mortgage insurance (MIP) is not covered by the Homeowners Protection Act. Loans after June 2013 with less than 10 percent down usually keep it for the life of the loan; refinancing to a conventional loan is the usual way out. Check your note and HUD's rules.");
    if (!A.ready) out.push("Enter the original value (the lower of the purchase price or appraisal at closing), the original loan amount, the rate, the term and the closing date to see the dates PMI can end.");
    if (A.ready && A.canRequest && !t.requestedOn && !t.endedOn) out.push(`You can ask in writing to cancel PMI now: the balance is at or below 80 percent of the original value${A.ltv ? ` (${(A.ltv * 100).toFixed(1)} percent)` : ""}. The servicer can require that the property hasn't lost value and that there's no second loan.`);
    if (!A.goodHistory) out.push("Cancellation on request needs a good payment history: no payment 30 or more days late in the last 12 months and none 60 or more days late in the last 24. The automatic end at 78 percent only needs you to be current.");
    if (A.appraisedLtv && A.appraisedLtv <= 0.75 && (!A.ltv || A.ltv > REQUEST_LTV)) out.push(`On the new appraisal the balance is ${(A.appraisedLtv * 100).toFixed(1)} percent of today's value. The Act counts the original value, but many servicers (following Fannie Mae and Freddie Mac rules) drop PMI on a new value after 2 to 5 years of payments; ask for their rule in writing.`);
    if (A.overpaid) out.push(`By the schedule, PMI should have ended by ${A.endBy}. About ${A.overMonths} month${A.overMonths === 1 ? "" : "s"} paid after that, ${money(A.overpaid)}. Ask for a refund; the Act requires unearned premiums back within ${REFUND_DAYS} days after cancellation.`);
    if (t.endedOn && today > A.refundBy) out.push(`PMI stopped on ${t.endedOn}; any unearned premium should have been refunded by ${A.refundBy}.`);
    if (t.requestedOn && !t.endedOn) out.push(`You asked on ${t.requestedOn}. If the servicer refuses, it must say why in writing; send the follow-up and file with the CFPB if it doesn't answer.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[property address, phone, email]")}`);
  const loanLine = t => `${t.loan ? `loan ${esc(t.loan)}` : "[loan number]"}${t.closedOn ? `, closed ${longDate(t.closedOn)}` : ""}`;
  function requestHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return p(longDate(today)) + p(`To: ${esc(t.servicer) || "[mortgage servicer]"}`) + p(`Re: Written request to cancel private mortgage insurance, ${loanLine(t)}`)
      + p(`Under the Homeowners Protection Act, 12 U.S.C. 4902(a), I ask you to cancel the private mortgage insurance on this loan.${t.currentBalance && t.originalValue ? ` The principal balance is ${money(t.currentBalance)}${t.balanceOn ? ` as of ${longDate(t.balanceOn)}` : ""}, ${(A.ltv * 100).toFixed(1)} percent of the original value of ${money(t.originalValue)}.` : ""}${A.requestOn ? ` By the amortization schedule, the balance reached 80 percent on ${longDate(A.requestOn)}.` : ""}`)
      + p(`${A.goodHistory ? "My payment history is good and I am current. " : ""}I am not aware of any second loan on the property or any decline in its value. If you require evidence of value, please tell me exactly what you need and who may provide it.`)
      + p(`Please confirm the cancellation in writing, stop charging the premium, and refund any unearned premium within ${REFUND_DAYS} days as the Act requires.`) + sign(name);
  }
  function followupHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return p(longDate(today)) + p(`To: ${esc(t.servicer) || "[mortgage servicer]"}`) + p(`Re: Private mortgage insurance still charged, ${loanLine(t)}`)
      + p(`${t.requestedOn ? `On ${longDate(t.requestedOn)} I asked in writing to cancel PMI. ` : ""}${A.endBy ? `By the original amortization schedule, PMI had to end no later than ${longDate(A.endBy)} (12 U.S.C. 4902(b) and (c)). ` : ""}You are still charging it.`)
      + (A.overpaid ? p(`I have paid about ${money(A.overpaid)} in premiums since then and ask for that amount back.`) : "")
      + p("Please stop the premium, refund what is owed, and send me the amortization schedule you used and your written reason for any refusal.") + sign(name);
  }
  function cfpbHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return p(longDate(today)) + p("To: Consumer Financial Protection Bureau (consumerfinance.gov/complaint)") + p(`Re: ${esc(t.servicer) || "[servicer]"}: private mortgage insurance not cancelled`)
      + p(`My mortgage${t.loan ? ` (${esc(t.loan)})` : ""}${t.closedOn ? ` closed on ${longDate(t.closedOn)}` : ""} with an original value of ${t.originalValue ? money(t.originalValue) : "[amount]"} and a loan of ${t.originalBalance ? money(t.originalBalance) : "[amount]"}.`)
      + p(`${t.requestedOn ? `I asked to cancel PMI in writing on ${longDate(t.requestedOn)}. ` : ""}${A.endBy ? `Under the Homeowners Protection Act it had to end by ${longDate(A.endBy)}. ` : ""}${t.endedOn ? `It stopped on ${longDate(t.endedOn)}.` : "It is still being charged."}${A.overpaid ? ` I estimate ${money(A.overpaid)} paid after it should have ended.` : ""}`)
      + p("I ask the servicer to cancel PMI and refund the premiums paid after the required end date.") + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    const add = (id, title, due, rule, steps) => out.push({ id, type: "deadline", kind: "pmi-removal", title, due, rule, steps, servedOn: t.closedOn, method: "", count: 1, done: false });
    if (A.ready && t.loanType === "conventional" && !t.endedOn) {
      if (!t.requestedOn) add("pmr-request", "PMI: you can ask to cancel (80 percent, by schedule)", A.requestOn, "12 U.S.C. 4902(a)", ["Send the written cancellation request."]);
      add("pmr-auto", "PMI should end automatically (78 percent, by schedule)", A.endBy, "12 U.S.C. 4902(b), (c)", ["Check the next statement; if still charged, send the follow-up."]);
    }
    if (t.endedOn) add("pmr-refund", "Unearned PMI premium refund due", A.refundBy, `${REFUND_DAYS} days after cancellation, 12 U.S.C. 4902(f)`, ["If not received, send the follow-up and file with the CFPB."]);
    return out;
  }

  return { TYPES, TAG, REQUEST_LTV, AUTO_LTV, read, set, attachDocs, schedule, analysis, warnings, requestHtml, followupHtml, cfpbHtml, deadlineEntries, money };
});
