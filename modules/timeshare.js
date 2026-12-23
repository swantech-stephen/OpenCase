// Getting out of a timeshare (#968). Cancelling within days of signing is in Cooling-off (cooling-off.js). After
// that: the contract and its fees, ways out (the developer's own exit or deed-back program, a hardship release, a
// complaint about what was promised at the sales presentation), and exit companies that charge upfront, which the
// FTC and state attorneys general warn about. Keeps the contract, the promises made, payments, each request to the
// resort, and drafts a deed-back request, a misrepresentation complaint and a letter disputing what an exit company
// was paid.
//
//   caseData.timeshare = { resort, contractNo, signedOn, state, price (cents), financed, loanBalance (cents),
//     yearlyFees (cents), feesCurrent, promises: [{ id: P1, said, by, proof: [uid] }], requests: [{ id: R1, what,
//     sentOn, answer, answeredOn }], exitCompany, exitPaid (cents), exitPaidOn, docs: [uid], notes }
//
// Pure logic with no DOM code, shared by the browser (window.Timeshare) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Timeshare = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const RECENT_DAYS = 15;     // signed this recently: the cooling-off period may still be open
  const FOLLOW_UP_DAYS = 30;
  const CHARGEBACK_DAYS = 120; // a common card-network window; the card's own terms control
  const REQUESTS = {
    deedback: "Deed-back or surrender through the developer's exit program",
    hardship: "Hardship release (job loss, illness, death in the family)",
    fees: "Explanation of a fee increase or special assessment",
    records: "Copy of the contract, disclosures and account history",
    other: "Other"
  };
  const TAG = "timeshare";

  function read(caseData) {
    const t = caseData && caseData.timeshare && typeof caseData.timeshare === "object" ? caseData.timeshare : {};
    return {
      resort: str(t.resort), contractNo: str(t.contractNo), signedOn: date(t.signedOn), state: str(t.state).toUpperCase().slice(0, 2),
      price: stored(t.price), financed: !!t.financed, loanBalance: stored(t.loanBalance), yearlyFees: stored(t.yearlyFees), feesCurrent: t.feesCurrent !== false,
      promises: (Array.isArray(t.promises) ? t.promises : []).filter(p => p && p.id).map(p => ({ id: str(p.id), said: str(p.said), by: str(p.by), proof: uids(p.proof) })),
      requests: (Array.isArray(t.requests) ? t.requests : []).filter(r => r && r.id).map(r => ({ id: str(r.id), what: REQUESTS[r.what] ? r.what : "other", sentOn: date(r.sentOn), answer: str(r.answer), answeredOn: date(r.answeredOn) })),
      exitCompany: str(t.exitCompany), exitPaid: stored(t.exitPaid), exitPaidOn: date(t.exitPaidOn), exitByCard: !!t.exitByCard, docs: uids(t.docs), notes: str(t.notes)
    };
  }
  const save = (caseData, t) => { caseData.timeshare = t; return t; };
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id).slice(1)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of ["signedOn", "exitPaidOn"]) if (k in f) { if (str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` }; t[k] = str(f[k]); }
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code." }; t.state = s; }
    for (const k of ["resort", "contractNo", "exitCompany", "notes"]) if (k in f) t[k] = str(f[k]);
    for (const k of ["price", "loanBalance", "yearlyFees", "exitPaid"]) if (k in f) t[k] = dollars(f[k]);
    for (const k of ["financed", "feesCurrent", "exitByCard"]) if (k in f) t[k] = f[k] === true || f[k] === "true";
    return { record: save(caseData, t) };
  }
  function addPromise(caseData, f = {}) {
    if (!str(f.said)) return { error: "What was said is required." };
    const t = read(caseData), p = { id: nextId(t.promises, "P"), said: str(f.said), by: str(f.by), proof: uids(f.proof) };
    t.promises.push(p); save(caseData, t); return { promise: p };
  }
  function removePromise(caseData, id) { const t = read(caseData), n = t.promises.length; t.promises = t.promises.filter(p => p.id !== id); if (t.promises.length === n) return { error: `No promise ${id}.` }; save(caseData, t); return { removed: id }; }
  function addRequest(caseData, f = {}) {
    if (f.what && !REQUESTS[f.what]) return { error: `what is one of ${Object.keys(REQUESTS).join(", ")}.` };
    if (str(f.sentOn) && !ISO.test(str(f.sentOn))) return { error: "sentOn should be YYYY-MM-DD." };
    const t = read(caseData), r = { id: nextId(t.requests, "R"), what: f.what || "deedback", sentOn: date(f.sentOn) || todayIso(), answer: "", answeredOn: "" };
    t.requests.push(r); save(caseData, t); return { request: r };
  }
  function updateRequest(caseData, id, f = {}) {
    const t = read(caseData), r = t.requests.find(x => x.id === id);
    if (!r) return { error: `No request ${id}.` };
    if ("answeredOn" in f) { if (str(f.answeredOn) && !ISO.test(str(f.answeredOn))) return { error: "answeredOn should be YYYY-MM-DD." }; r.answeredOn = str(f.answeredOn); }
    if ("answer" in f) { r.answer = str(f.answer); if (r.answer && !r.answeredOn) r.answeredOn = todayIso(); }
    save(caseData, t); return { request: r };
  }
  function attachDocs(caseData, list = [], promiseId = "") {
    const t = read(caseData);
    if (promiseId) { const p = t.promises.find(x => x.id === promiseId); if (!p) return { error: `No promise ${promiseId}.` }; p.proof = uids([...p.proof, ...list]); }
    else t.docs = uids([...t.docs, ...list]);
    save(caseData, t); return { ok: true };
  }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const age = t.signedOn ? daysBetween(t.signedOn, today) : null;
    const chargebackBy = t.exitPaid && t.exitByCard && t.exitPaidOn ? addDays(t.exitPaidOn, CHARGEBACK_DAYS) : "";
    return { age, recent: age != null && age <= RECENT_DAYS, open: t.requests.filter(r => !r.answer), chargebackBy, tenYearFees: t.yearlyFees * 10 };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (A.recent) out.push(`Signed ${A.age} day${A.age === 1 ? "" : "s"} ago: the cancellation period may still be open. Check Cancel in the cooling-off period first, today.`);
    if (t.exitCompany || t.exitPaid) out.push("The FTC and state attorneys general warn about timeshare exit companies that charge upfront fees and don't deliver. Ask for a written guarantee and check complaints before paying anything more.");
    if (A.chargebackBy) out.push(today > A.chargebackBy ? `The usual card dispute window (${CHARGEBACK_DAYS} days from ${t.exitPaidOn}) may have passed; ask the card issuer anyway.` : `Paid the exit company by card: dispute it with the card issuer by about ${A.chargebackBy} if they didn't deliver.`);
    if (!t.feesCurrent) out.push("Unpaid maintenance fees can be sent to collections, reported on credit, or lead to foreclosure on the timeshare interest. Ask the resort in writing about a deed-back before fees pile up.");
    if (t.financed && t.loanBalance) out.push(`There's a loan balance of ${money(t.loanBalance)}: most deed-back programs require the loan be paid off first.`);
    if (t.promises.length) out.push("Promises made at the sales presentation that aren't in the contract (rental income, resale value, investment) are common in complaints to the state attorney general; note who said each and any proof.");
    if (!t.requests.length) out.push("Ask the resort, in writing, whether it has its own exit or deed-back program; many large developers do.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  const head = (t, today, re, to) => p(longDate(today)) + p(`To: ${to || esc(t.resort) || "[resort or developer], owner services"}`) + p(`Re: ${re}<br>Contract ${esc(t.contractNo) || "[number]"}${t.signedOn ? `, signed ${longDate(t.signedOn)}` : ""}`);
  function deedbackHtml(caseData, { name = "", today = todayIso(), reason = "" } = {}) {
    const t = read(caseData);
    return head(t, today, "Request to surrender my timeshare interest (deed-back)")
      + p(`I ask to return my interest${t.resort ? ` at ${esc(t.resort)}` : ""} to the developer through its deed-back, surrender or exit program, or a hardship release.${reason ? ` ${esc(reason)}` : ""}`)
      + p(`My maintenance fees are ${t.feesCurrent ? "current" : "[current / past due]"}${t.yearlyFees ? ` (${money(t.yearlyFees)} a year)` : ""}${t.financed ? `, and the loan balance is ${t.loanBalance ? money(t.loanBalance) : "[amount]"}` : ""}.`)
      + p("Please tell me in writing what the program requires, any cost, and how long it takes. Please also send a copy of my contract, the disclosures I was given, and my account history.") + sign(name);
  }
  function complaintHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData);
    const items = t.promises.length ? `<ol>${t.promises.map(x => `<li>${esc(x.said)}${x.by ? ` (said by ${esc(x.by)})` : ""}${x.proof.length ? `. Proof: ${x.proof.map(u => esc(label(u))).join(", ")}` : ""}</li>`).join("")}</ol>` : p("[What you were told at the sales presentation]");
    return head(t, today, "Consumer complaint: timeshare sales practices", `${esc(t.state) || "[state]"} Attorney General, consumer protection`)
      + p(`Company: ${esc(t.resort) || "[resort or developer]"}. Purchase price ${t.price ? money(t.price) : "[amount]"}.`)
      + p("At the sales presentation I was told:") + items
      + p("None of this is in the contract, and I relied on it in buying. I ask the office to review these sales practices and to help me get out of the contract.") + sign(name);
  }
  function exitDisputeHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.exitCompany) || "[exit company]"}`) + p(`Re: Refund of ${t.exitPaid ? money(t.exitPaid) : "[amount]"} paid${t.exitPaidOn ? ` on ${longDate(t.exitPaidOn)}` : ""}`)
      + p(`I paid you to get me out of my timeshare${t.resort ? ` at ${esc(t.resort)}` : ""}. That has not happened. Please refund the full amount within 14 days. I am keeping a copy of this letter for my card issuer and the state attorney general.`) + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    for (const r of A.open) out.push({ id: `tms-follow-${r.id}`, type: "deadline", kind: "timeshare", title: `Follow up: ${REQUESTS[r.what].toLowerCase()}`, due: addDays(r.sentOn, FOLLOW_UP_DAYS), rule: `${FOLLOW_UP_DAYS} days after asking`, steps: ["Ask again in writing and keep a copy."], servedOn: r.sentOn, method: "", count: 1, done: false });
    if (A.chargebackBy) out.push({ id: "tms-chargeback", type: "deadline", kind: "timeshare", title: "Dispute the exit company charge with the card issuer", due: A.chargebackBy, rule: `About ${CHARGEBACK_DAYS} days from payment (the card's terms control)`, steps: ["Send the refund letter, then file the dispute with the card issuer."], servedOn: t.exitPaidOn, method: "", count: 1, done: false });
    return out;
  }

  return { REQUESTS, TAG, read, set, addPromise, removePromise, addRequest, updateRequest, attachDocs, analysis, warnings, deedbackHtml, complaintHtml, exitDisputeHtml, deadlineEntries, money };
});
