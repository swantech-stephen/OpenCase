// Student loans (#836). A borrower behind on student loans needs to know which loans are federal and which are
// private, what collection is coming (wage garnishment, tax refund offset, a lawsuit on a private loan) and what to ask
// for. Federal loan programs and repayment plans change; this points to studentaid.gov rather than naming every plan.
// Kept as:
//
//   caseData.studentLoans = { state, loans: [{ id, servicer, kind: federal|private, balance (cents),
//     status: current|delinquent|default|collection, lastPaidOn, notes }],
//     awgNoticeOn, hearingAskedOn, offsetNoticeOn, recordsAskedOn, suedOn, answerDays (number), options: [ids] }
//
// Pure logic with no DOM code, shared by the browser (window.StudentLoans) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.StudentLoans = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const lim = () => (typeof module === "object" && module.exports ? require("./limitations") : self.Limitations);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addYears = (d, n) => `${Number(d.slice(0, 4)) + n}${d.slice(4)}`;
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => { if (v === "" || v == null) return 0; if (typeof v === "number") return Math.round(v); const n = Number(String(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };

  const STATES = { GA: "Georgia", FL: "Florida", AL: "Alabama", SC: "South Carolina", TN: "Tennessee", CA: "California", NC: "North Carolina", VA: "Virginia", TX: "Texas", US: "Another state" };
  const KINDS = { federal: "Federal", private: "Private" };
  const STATUS = { current: "Current", delinquent: "Behind", default: "In default", collection: "With a collector" };
  // Things to look into. Eligibility depends on the loan type and facts; studentaid.gov and the servicer decide.
  const OPTIONS = {
    idr: { label: "Income-driven repayment", federal: true, text: "A payment based on income and family size; can be as low as $0. Plans change; studentaid.gov lists the current ones." },
    rehab: { label: "Loan rehabilitation", federal: true, text: "Usually 9 on-time, voluntary payments in 10 months, set from your income; takes the loan out of default and removes the default from the credit report. Generally once per loan." },
    consolidate: { label: "Consolidation out of default", federal: true, text: "A new Direct Consolidation Loan pays off the defaulted loans; usually requires an income-driven plan or a few payments first." },
    pause: { label: "Deferment or forbearance", federal: true, text: "Pauses payments for school, unemployment, hardship or military service; interest may grow." },
    closed: { label: "Closed school discharge", federal: true, text: "When the school closed while you were enrolled or soon after you left." },
    defense: { label: "Borrower defense", federal: true, text: "When the school misled you or broke state law about the program." },
    tpd: { label: "Total and permanent disability discharge", federal: true, text: "With an SSA disability finding, VA rating or a doctor's certification." },
    pslf: { label: "Public Service Loan Forgiveness", federal: true, text: "After 120 qualifying payments while working full-time for government or a qualifying nonprofit." },
    settle: { label: "Settlement (private loans)", federal: false, text: "Private lenders and collectors sometimes settle a defaulted loan for less, often as a lump sum; get it in writing first." }
  };
  const DATES = ["awgNoticeOn", "hearingAskedOn", "offsetNoticeOn", "recordsAskedOn", "suedOn"];
  const AWG_DAYS = 30; // a written hearing request within 30 days of the notice holds off garnishment until the decision (31 C.F.R. § 285.11; 34 C.F.R. part 34)

  const id = () => Math.random().toString(36).slice(2, 10);
  function readLoan(l) {
    return { id: str(l.id) || id(), servicer: str(l.servicer), kind: KINDS[l.kind] ? l.kind : "", balance: Number(l.balance) || 0,
      status: STATUS[l.status] ? l.status : "", lastPaidOn: ISO.test(str(l.lastPaidOn)) ? str(l.lastPaidOn) : "", notes: str(l.notes) };
  }
  function read(caseData) {
    const t = caseData && caseData.studentLoans && typeof caseData.studentLoans === "object" ? caseData.studentLoans : {};
    const out = { state: STATES[t.state] ? t.state : "", loans: Array.isArray(t.loans) ? t.loans.filter(l => l && typeof l === "object").map(readLoan) : [],
      answerDays: Number(t.answerDays) > 0 ? Math.round(Number(t.answerDays)) : 0, options: Array.isArray(t.options) ? t.options.filter(o => OPTIONS[o]) : [] };
    DATES.forEach(k => { out[k] = str(t[k]); });
    return out;
  }
  const store = caseData => { if (!caseData.studentLoans || typeof caseData.studentLoans !== "object") caseData.studentLoans = {}; return caseData.studentLoans; };
  function set(caseData, f = {}) {
    if (f.state && !STATES[f.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    for (const k of DATES) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if (f.answerDays !== undefined && f.answerDays !== "" && !(Number(f.answerDays) >= 0)) return { error: "Answer days should be a number." };
    const t = store(caseData);
    for (const k of DATES.concat(["state"])) if (f[k] !== undefined) t[k] = str(f[k]);
    if (f.answerDays !== undefined) t.answerDays = Number(f.answerDays) > 0 ? Math.round(Number(f.answerDays)) : 0;
    return { loans: read(caseData) };
  }
  function checkLoan(f) {
    if (f.kind && !KINDS[f.kind]) return `Kind is one of: ${Object.keys(KINDS).join(", ")}.`;
    if (f.status && !STATUS[f.status]) return `Status is one of: ${Object.keys(STATUS).join(", ")}.`;
    if (f.lastPaidOn && !ISO.test(str(f.lastPaidOn))) return "lastPaidOn should be YYYY-MM-DD.";
    if (f.balance !== undefined && (Number.isNaN(cents(f.balance)) || cents(f.balance) < 0)) return "Balance should be an amount in dollars.";
    return "";
  }
  function addLoan(caseData, f = {}) {
    const err = checkLoan(f); if (err) return { error: err };
    if (!str(f.servicer)) return { error: "Name the servicer, lender or collector." };
    const t = store(caseData); if (!Array.isArray(t.loans)) t.loans = [];
    const l = readLoan({ ...f, id: id(), balance: cents(f.balance) });
    t.loans.push(l);
    return { loan: l };
  }
  function updateLoan(caseData, loanId, f = {}) {
    const err = checkLoan(f); if (err) return { error: err };
    const t = store(caseData), l = (t.loans || []).find(x => x && x.id === loanId);
    if (!l) return { error: "No such loan." };
    for (const k of ["servicer", "kind", "status", "lastPaidOn", "notes"]) if (f[k] !== undefined) l[k] = str(f[k]);
    if (f.balance !== undefined) l.balance = cents(f.balance);
    return { loan: readLoan(l) };
  }
  function removeLoan(caseData, loanId) {
    const t = store(caseData), before = (t.loans || []).length;
    t.loans = (t.loans || []).filter(x => x && x.id !== loanId);
    return t.loans.length < before ? { ok: true } : { error: "No such loan." };
  }
  function toggleOption(caseData, opt, on) {
    if (!OPTIONS[opt]) return { error: `Option is one of: ${Object.keys(OPTIONS).join(", ")}.` };
    const t = store(caseData), cur = new Set(read(caseData).options);
    (on === undefined ? !cur.has(opt) : on) ? cur.add(opt) : cur.delete(opt);
    t.options = [...cur];
    return { options: t.options };
  }

  function totals(caseData) {
    const t = read(caseData), sum = k => t.loans.filter(l => l.kind === k).reduce((a, l) => a + l.balance, 0);
    return { federal: sum("federal"), private: sum("private"), other: t.loans.filter(l => !l.kind).reduce((a, l) => a + l.balance, 0), total: t.loans.reduce((a, l) => a + l.balance, 0) };
  }
  /** Time limit to sue on each private loan in default: the state's written-contract period from the last payment */
  function privateLimits(caseData) {
    const t = read(caseData), L = lim(), rule = t.state && L && L.LIMITS[t.state] && L.LIMITS[t.state]["written-contract"];
    return t.loans.filter(l => l.kind === "private" && l.lastPaidOn).map(l => ({ id: l.id, servicer: l.servicer, lastPaidOn: l.lastPaidOn, until: rule ? addYears(l.lastPaidOn, rule.years) : "", years: rule ? rule.years : 0, cite: rule ? rule.cite : "" }));
  }
  function dates(caseData) {
    const t = read(caseData);
    return { hearingBy: t.awgNoticeOn ? addDays(t.awgNoticeOn, AWG_DAYS) : "", answerBy: t.suedOn && t.answerDays ? addDays(t.suedOn, t.answerDays) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    if (!t.loans.length) out.push("List each loan. studentaid.gov (sign in) shows every federal loan and its servicer; private loans show on your credit report.");
    if (t.loans.some(l => !l.kind)) out.push("Mark each loan federal or private: the rules, the options and the time limits are different.");
    if (t.awgNoticeOn && !t.hearingAskedOn) out.push(d.hearingBy >= today ? `Wage garnishment notice dated ${longDate(t.awgNoticeOn)}: ask for a hearing in writing by ${longDate(d.hearingBy)} to hold off garnishment until it's decided. Garnishment can take up to 15% of disposable pay.` : `The 30 days after the garnishment notice (${longDate(d.hearingBy)}) have passed. You can still ask for a hearing, but garnishment may start meanwhile; rehabilitation or consolidation can stop it.`);
    if (t.offsetNoticeOn) out.push("A Treasury offset notice means a tax refund or some federal benefits can be taken. The notice says how to ask for a review and by when; a partial Social Security offset has limits.");
    if (t.loans.some(l => l.kind === "federal" && (l.status === "default" || l.status === "collection"))) out.push("Federal loans in default: rehabilitation or consolidation can get them out of default and stop garnishment and offsets. Ask the collector or the Default Resolution Group for the options in writing.");
    if (t.loans.some(l => l.kind === "federal" && l.status === "delinquent")) out.push("Federal loans that are behind but not yet in default (usually 270 days): ask the servicer for an income-driven payment or a deferment or forbearance now.");
    if (t.loans.some(l => l.kind === "federal")) out.push("Federal student loans generally have no time limit for collection, unlike most private debts.");
    for (const p of privateLimits(caseData)) if (p.until) out.push(`Private loan (${p.servicer}): last paid ${longDate(p.lastPaidOn)}; the ${STATES[t.state]} written-contract period is ${p.years} years (${p.cite}), around ${longDate(p.until)}. A payment or written promise can restart some periods; check before paying on an old private loan.`);
    if (t.loans.some(l => l.kind === "private" && (l.status === "default" || l.status === "collection")) && !t.recordsAskedOn) out.push("On a private loan in collection, ask the collector to prove it owns the loan: the signed note, the chain of transfers and the payment history. Use Debt collector letters for validation.");
    if (t.suedOn) out.push(d.answerBy ? `Sued on ${longDate(t.suedOn)}: the answer is due around ${longDate(d.answerBy)}. Use Sued over a debt to respond; ownership and time limits are common defenses on private loans.` : "You were sued: enter how many days the summons gives you to answer, and use Sued over a debt.");
    return out;
  }

  const sign = name => `<p>Sincerely,<br><br>${esc(name || "[Your name]")}<br>[Address]<br>[Last four of SSN or account number]</p>`;
  function hearingRequestHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData);
    return `<p>${esc(longDate(date))}</p><p>[Agency or collector named on the notice]<br>[Address on the notice]</p>
<p><strong>Re: Request for a hearing on administrative wage garnishment${t.awgNoticeOn ? `, notice dated ${esc(longDate(t.awgNoticeOn))}` : ""}</strong></p>
<p>I request a hearing on the proposed garnishment of my wages. I am sending this within 30 days of the notice, and I ask that no garnishment order issue until the hearing is decided.</p>
<p>I object because: [check what applies: I don't owe the debt or the amount is wrong; the loan is not in default; I'm on a payment plan or rehabilitating the loan; garnishment would cause extreme financial hardship (attach income and expenses); I've been at my job less than 12 months after an involuntary job loss; the loan should be discharged].</p>
<p>Please send me copies of the records the agency relies on (the promissory note, the payment history and the default date) before the hearing. I ask for a [written / phone / in-person] hearing.</p>
${sign(name)}`;
  }
  function recordsRequestHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData);
    return `<p>${esc(longDate(date))}</p><p>[Servicer, lender or collector]</p>
<p><strong>Re: Request for loan records</strong></p>
<p>Please send me, for each of my student loans${t.loans.length ? ` (${t.loans.map(l => esc(l.servicer)).join(", ")})` : ""}:</p>
<ol><li>The signed promissory note and any loan application.</li><li>The full payment history, including how each payment was applied.</li>
<li>The date of default and how it was determined.</li><li>For a loan that was sold or transferred, every transfer and the current owner.</li>
<li>Any deferments, forbearances and their dates.</li></ol>
${sign(name)}`;
  }
  function privateDisputeHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData), p = privateLimits(caseData)[0];
    return `<p>${esc(longDate(date))}</p><p>[Collector or lender]</p>
<p><strong>Re: Private student loan, account [number]</strong></p>
<p>I dispute this debt and ask you to validate it: the signed loan agreement, proof you own the loan with every transfer, the full payment history and how the amount you claim was calculated.</p>
${p && p.until ? `<p>My records show the last payment was on ${esc(longDate(p.lastPaidOn))}.</p>` : ""}
<p>Until you send this, please stop collection. Contact me only in writing.</p>
${sign(name)}`;
  }
  function checklistHtml(caseData) {
    const t = read(caseData), tot = totals(caseData);
    return `<h2>Student loans: where things stand</h2>
<table border="1" cellpadding="4" style="border-collapse: collapse;"><tr><th>Servicer or collector</th><th>Type</th><th>Status</th><th>Balance</th><th>Last paid</th></tr>
${t.loans.map(l => `<tr><td>${esc(l.servicer)}</td><td>${esc(KINDS[l.kind] || "?")}</td><td>${esc(STATUS[l.status] || "")}</td><td>${esc(money(l.balance))}</td><td>${esc(l.lastPaidOn)}</td></tr>`).join("") || "<tr><td colspan=\"5\">[Add loans]</td></tr>"}
</table>
<p>Total ${esc(money(tot.total))} (federal ${esc(money(tot.federal))}, private ${esc(money(tot.private))}).</p>
${t.options.length ? `<h3>Options to ask about</h3><ul>${t.options.map(o => `<li><strong>${esc(OPTIONS[o].label)}:</strong> ${esc(OPTIONS[o].text)}</li>`).join("")}</ul>` : ""}
<ul><li>Sign in at studentaid.gov to see every federal loan, its servicer and status.</li><li>Get a free credit report for the private loans.</li><li>Gather recent pay stubs or tax returns for income-based options.</li></ul>
<p><em>Information, not legal advice.</em></p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "student-loans", title, due, rule, steps: [], servedOn: "", method: "", count: 1, done: false }); };
    if (!t.hearingAskedOn) push("sl-awg", "Ask for a wage garnishment hearing (holds off garnishment)", d.hearingBy, "30 days from the garnishment notice");
    push("sl-answer", "Answer the student loan lawsuit", d.answerBy, `${t.answerDays} days from service`);
    return out;
  }

  return { STATES, KINDS, STATUS, OPTIONS, AWG_DAYS, read, set, addLoan, updateLoan, removeLoan, toggleOption, totals, privateLimits, dates, warnings, hearingRequestHtml, recordsRequestHtml, privateDisputeHtml, checklistHtml, deadlineEntries, money };
});
