// Co-signer: getting off a loan or lease, or handling a collection on one (#982). A co-signer (or lease guarantor)
// owes the whole debt if the borrower stops paying, and it shows on their credit. Ways out are a co-signer release
// (common on private student loans after a run of on-time payments), the borrower refinancing alone, paying it off,
// or settling. Keeps the account, its status, payments the co-signer made, requests to the lender, documents
// (exhibits), and drafts a release request, a request for the payment history and a letter asking the borrower to
// repay or refinance.
//
//   caseData.cosigner = { borrower, lender, kind, account, balance, monthly, signedOn, status, behindSince,
//     noticeGiven, onTime, paid: [{ id: P1, on, amount }], releaseAskedOn, releaseAnswer, historyAskedOn,
//     historyGotOn, borrowerAskedOn, responseDays, docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.Cosigner) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Cosigner = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const KINDS = { student: "Private student loan", car: "Car loan", personal: "Personal loan", card: "Credit card", mortgage: "Mortgage", lease: "Apartment lease (guarantor)", other: "Other" };
  const STATUS = { current: "Current", behind: "Behind on payments", collections: "In collections", sued: "Lawsuit filed", paid: "Paid off or settled" };
  const NOTICE = { yes: "Yes", no: "No", unsure: "Not sure" };
  const DEFAULT_RESPONSE_DAYS = 30;
  const DATES = ["signedOn", "behindSince", "releaseAskedOn", "historyAskedOn", "historyGotOn", "borrowerAskedOn"];
  const TEXT = ["borrower", "lender", "account", "releaseAnswer"];
  const MONEY = ["balance", "monthly"];
  const TAG = "cosigner";

  function read(caseData) {
    const t = caseData && caseData.cosigner && typeof caseData.cosigner === "object" ? caseData.cosigner : {};
    const out = { kind: KINDS[t.kind] ? t.kind : "student", status: STATUS[t.status] ? t.status : "current", noticeGiven: NOTICE[t.noticeGiven] ? t.noticeGiven : "unsure",
      onTime: Number.isInteger(t.onTime) && t.onTime >= 0 ? t.onTime : 0, responseDays: Number.isInteger(t.responseDays) && t.responseDays > 0 ? t.responseDays : DEFAULT_RESPONSE_DAYS,
      paid: (Array.isArray(t.paid) ? t.paid : []).filter(x => x && x.id).map(x => ({ id: str(x.id), on: date(x.on), amount: stored(x.amount) })), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); }); MONEY.forEach(k => { out[k] = stored(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.cosigner = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("kind" in f && !KINDS[f.kind]) return { error: `kind is one of ${Object.keys(KINDS).join(", ")}.` };
    if ("status" in f && !STATUS[f.status]) return { error: `status is one of ${Object.keys(STATUS).join(", ")}.` };
    if ("noticeGiven" in f && !NOTICE[f.noticeGiven]) return { error: "noticeGiven is yes, no or unsure." };
    for (const k of ["onTime", "responseDays"]) if (k in f) { const n = Number(f[k]); if (!Number.isInteger(n) || n < (k === "onTime" ? 0 : 1) || n > 600) return { error: `${k} is a whole number.` }; t[k] = n; }
    for (const k of [...TEXT, ...DATES, "kind", "status", "noticeGiven"]) if (k in f) t[k] = str(f[k]);
    for (const k of MONEY) if (k in f) t[k] = dollars(f[k]);
    return { record: save(caseData, t) };
  }
  function addPayment(caseData, f = {}) {
    const amount = dollars(f.amount);
    if (!amount) return { error: "Amount is required." };
    if (str(f.on) && !ISO.test(str(f.on))) return { error: "on should be YYYY-MM-DD." };
    const t = read(caseData), x = { id: `P${t.paid.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, on: date(f.on), amount };
    t.paid.push(x); t.paid.sort((a, b) => (a.on || "9999").localeCompare(b.on || "9999")); save(caseData, t); return { payment: x };
  }
  function removePayment(caseData, id) { const t = read(caseData), n = t.paid.length; t.paid = t.paid.filter(x => x.id !== id); if (n === t.paid.length) return { error: `No payment ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData) {
    const t = read(caseData);
    return { paidByMe: t.paid.reduce((s, x) => s + x.amount, 0),
      historyDue: t.historyAskedOn && !t.historyGotOn ? addDays(t.historyAskedOn, t.responseDays) : "",
      releaseDue: t.releaseAskedOn && !t.releaseAnswer ? addDays(t.releaseAskedOn, t.responseDays) : "",
      borrowerDue: t.borrowerAskedOn ? addDays(t.borrowerAskedOn, t.responseDays) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    out.push(t.kind === "lease" ? "A guarantor usually owes unpaid rent and damages if the tenant doesn't pay. Check whether the guaranty ends with the original lease term or covers renewals." : "A co-signer owes the whole balance if the borrower doesn't pay, and late payments show on the co-signer's credit too.");
    if (t.kind === "student") out.push(`Many private student lenders release a co-signer after 12 to 48 on-time payments in a row and a credit check of the borrower.${t.onTime ? ` On-time payments so far: ${t.onTime}.` : ""} Ask the lender for its exact rule in writing.`);
    else if (t.kind !== "lease") out.push("Most loans other than student loans have no co-signer release; the usual ways off are the borrower refinancing alone, selling the item and paying it off, or paying it down.");
    if (t.status === "behind" || t.status === "collections") out.push("Ask the lender in writing to send you notice of any missed payment, and consider paying the missed amounts to protect your credit while you sort it out. Keep proof of every payment you make.");
    if (t.status === "collections") out.push("If a debt collector contacts you, you can ask them to verify the debt; see Debt collector letters.");
    if (t.status === "sued") out.push("A lawsuit has a deadline to answer, often 20 to 30 days from being served. See Debt lawsuit defense now.");
    if (t.noticeGiven === "no" && t.kind !== "lease" && t.kind !== "mortgage") out.push("For most consumer loans, federal rules require lenders to give a co-signer a separate “Notice to Cosigner” before signing. If you never got one, mention it in a complaint to the CFPB or your state attorney general.");
    if (A.paidByMe) out.push(`You've paid ${money(A.paidByMe)} on the borrower's debt. You may be able to ask the borrower to repay it, and small claims is often the practical court for that.`);
    if (A.historyDue && today > A.historyDue) out.push(`No payment history by ${A.historyDue}: ask again in writing.`);
    if (A.releaseDue && today > A.releaseDue) out.push(`No answer on the release by ${A.releaseDue}: ask again, and if refused, ask for the reason in writing.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  const head = (t, today) => p(longDate(today)) + p(`To: ${esc(t.lender) || "[lender or landlord]"}`) + p(`Re: ${esc(KINDS[t.kind])}${t.account ? `, account ${esc(t.account)}` : ""}<br>Borrower: ${esc(t.borrower) || "[borrower]"}<br>Co-signer: [your name]`);
  function releaseHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today) + p(`I am the co-signer${t.kind === "lease" ? " (guarantor)" : ""} on this account. I ask that I be released from it.${t.onTime ? ` The account has ${t.onTime} on-time payments.` : ""}`)
      + p("Please tell me in writing what is required for a co-signer release, send any application, and if you deny it, give me the reasons in writing.")
      + p("Until I am released, please send me a copy of any notice of a missed payment at the same time you send it to the borrower.") + sign(name);
  }
  function historyHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today) + p("As co-signer, please send me:") + `<ol><li>A copy of the contract and anything I signed, including any Notice to Cosigner.</li><li>The full payment history, with any late fees and charges.</li><li>The current balance and a payoff amount.</li><li>Every notice sent to the borrower about missed payments or default.</li><li>What you have reported to the credit bureaus about me.</li></ol>`
      + p(`Please send them within ${t.responseDays} days.`) + sign(name);
  }
  function borrowerHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.borrower) || "[borrower]"}`) + p(`Re: ${esc(KINDS[t.kind])}${t.lender ? ` with ${esc(t.lender)}` : ""}`)
      + p(`I co-signed this ${t.kind === "lease" ? "lease" : "loan"} for you.${t.status !== "current" && t.status !== "paid" ? ` It is now ${esc(STATUS[t.status].toLowerCase())}, which affects my credit.` : ""}`)
      + (A.paidByMe ? p(`I have paid ${money(A.paidByMe)} toward it:`) + `<ul>${t.paid.map(x => `<li>${x.on ? `${longDate(x.on)}: ` : ""}${money(x.amount)}</li>`).join("")}</ul>` + p(`Please repay me ${money(A.paidByMe)} by ${longDate(addDays(today, t.responseDays))}.`) : "")
      + p(t.kind === "student" ? "Please also apply for a co-signer release or refinance the loan in your own name." : t.kind === "lease" ? "Please also ask the landlord to remove me as guarantor at renewal." : "Please also refinance the loan in your own name or otherwise get me removed from it.")
      + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    const e = (id, title, due, from, step) => out.push({ id, type: "deadline", kind: "cosigner", title, due, rule: `${t.responseDays} days after asking`, steps: [step], servedOn: from, method: "", count: 1, done: false });
    if (A.historyDue) e("csg-history", "Payment history due from the lender", A.historyDue, t.historyAskedOn, "Ask again in writing.");
    if (A.releaseDue) e("csg-release", "Answer on the co-signer release", A.releaseDue, t.releaseAskedOn, "Ask again; ask for reasons in writing.");
    return out;
  }

  return { KINDS, STATUS, NOTICE, TAG, read, set, addPayment, removePayment, attachDocs, analysis, warnings, releaseHtml, historyHtml, borrowerHtml, deadlineEntries, money };
});
