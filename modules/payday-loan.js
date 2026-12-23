// Payday or title loan (#930). A high-cost short-term lender is pulling money from a bank account, rolling the loan
// over, threatening, or about to take a car. This keeps the loan (amount, fee, term, rollovers) and works out the
// APR it comes to; flags the Military Lending Act (a 36% cap for active-duty servicemembers and dependents, 10
// U.S.C. § 987, and a loan that breaks it is void) and a lender without a state license; finds the last day to stop
// the next pull (a stop-payment order to the bank at least three business days before, 12 C.F.R. § 1005.10(c));
// counts failed pulls (the CFPB payday rule generally bars a third try after two in a row fail without new
// permission, 12 C.F.R. § 1041.8); and keeps a log of payments, fees and failed pulls. Drafts a revocation of the
// withdrawal authorization, a stop-payment request to the bank, a payment plan request and a complaint summary.
//
//   caseData.paydayLoan = { lender, kind, state, online, licensed, military, amount, fee (cents), termDays, takenOn,
//     rollovers, bank, account, nextPullOn, revokedOn, stopPaymentOn, complaintOn, notes,
//     log: [{ id, date, type: payment|fee|failed, amount (cents), note }] }
//
// Pure logic with no DOM code, shared by the browser (window.PaydayLoan) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PaydayLoan = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const node = typeof module === "object" && module.exports;
  const clerkDates = () => (node ? require("./clerk-dates") : self.ClerkDates);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const cents = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const fromInput = v => (typeof v === "number" ? Math.round(v * 100) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);
  const bool = v => v === true || v === "true";
  const whole = (v, max) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 && n <= max ? n : 0; };

  const KINDS = { payday: "Payday loan", installment: "Installment loan", title: "Car title loan" };
  const LICENSED = { unknown: "Not sure", yes: "Yes", no: "No" };
  const TYPES = { payment: "Payment I made", fee: "Fee or rollover charge", failed: "Pull that bounced" };
  const DATES = ["takenOn", "nextPullOn", "revokedOn", "stopPaymentOn", "complaintOn"];
  const TEXT = ["lender", "bank", "account", "notes"];

  function read(caseData) {
    const t = caseData && caseData.paydayLoan && typeof caseData.paydayLoan === "object" ? caseData.paydayLoan : {};
    const out = { kind: KINDS[t.kind] ? t.kind : "payday", state: str(t.state).toUpperCase().slice(0, 2), online: bool(t.online), military: bool(t.military),
      licensed: LICENSED[t.licensed] ? t.licensed : "unknown", amount: cents(t.amount), fee: cents(t.fee), termDays: whole(t.termDays, 3650), rollovers: whole(t.rollovers, 500),
      log: (Array.isArray(t.log) ? t.log : []).filter(x => x && ISO.test(str(x.date)) && TYPES[x.type]).map(x => ({ id: str(x.id), date: str(x.date), type: x.type, amount: cents(x.amount), note: str(x.note) })).sort((a, b) => a.date.localeCompare(b.date)) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.paydayLoan = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    for (const [k, list] of [["kind", KINDS], ["licensed", LICENSED]]) if (k in f && str(f[k]) && !list[str(f[k])]) return { error: `${k} is one of ${Object.keys(list).join(", ")}.` };
    if ("termDays" in f && str(f.termDays) && !(Number(f.termDays) > 0 && Number(f.termDays) <= 3650)) return { error: "termDays is the number of days until it's due, like 14." };
    if ("rollovers" in f && str(f.rollovers) && !(Number(f.rollovers) >= 0 && Number(f.rollovers) <= 500)) return { error: "rollovers is a count, like 3." };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("state" in f) t.state = str(f.state).toUpperCase();
    ["kind", "licensed"].forEach(k => { if (k in f && str(f[k])) t[k] = str(f[k]); });
    ["online", "military"].forEach(k => { if (k in f) t[k] = bool(f[k]); });
    ["amount", "fee"].forEach(k => { if (k in f) t[k] = fromInput(f[k]); });
    if ("termDays" in f) t.termDays = whole(f.termDays, 3650);
    if ("rollovers" in f) t.rollovers = whole(f.rollovers, 500);
    return { record: save(caseData, t) };
  }
  /** A payment, fee or bounced pull: { date, type: payment|fee|failed, amount (dollars), note } */
  function addEntry(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Give the date as YYYY-MM-DD." };
    if (!TYPES[str(f.type)]) return { error: `type is one of ${Object.keys(TYPES).join(", ")}.` };
    const t = read(caseData), x = { id: id(), date: str(f.date), type: str(f.type), amount: fromInput(f.amount), note: str(f.note) };
    t.log.push(x); save(caseData, t);
    return { entry: x };
  }
  function removeEntry(caseData, rid) {
    const t = read(caseData), n = t.log.length;
    t.log = t.log.filter(x => x.id !== rid);
    if (t.log.length === n) return { error: `No entry ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  /** The yearly rate the fee works out to, rounded to a whole percent; 0 when it can't be worked out */
  function apr(caseData) {
    const t = read(caseData);
    if (!t.amount || !t.fee || !t.termDays) return 0;
    return Math.round((t.fee / t.amount) * (365 / t.termDays) * 100);
  }
  function totals(caseData) {
    const t = read(caseData), sum = type => t.log.filter(x => x.type === type).reduce((s, x) => s + x.amount, 0);
    const paid = sum("payment"), fees = Math.max(sum("fee"), t.fee * (t.rollovers + (t.fee ? 1 : 0)));
    return { borrowed: t.amount, paid, fees, towardPrincipal: Math.max(0, Math.min(t.amount, paid - fees)), failed: t.log.filter(x => x.type === "failed").length, failedInARow: inARow(t.log) };
  }
  function inARow(log) {
    let n = 0;
    for (let i = log.length - 1; i >= 0; i--) { if (log[i].type === "failed") n++; else if (log[i].type === "payment") break; }
    return n;
  }
  const isBankDay = iso => { const w = new Date(`${iso}T12:00:00Z`).getUTCDay(); return w !== 0 && w !== 6 && !clerkDates().holidayName(iso); };
  /** The last day to give the bank a stop-payment order: three business days before the pull */
  function stopBy(caseData) {
    const t = read(caseData);
    if (!t.nextPullOn) return "";
    let d = t.nextPullOn, left = 3;
    while (left > 0) { d = addDays(d, -1); if (isBankDay(d)) left--; }
    return d;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = apr(caseData), T = totals(caseData), S = stopBy(caseData), out = [];
    if (A) out.push(`The fee works out to about ${A}% a year (APR).`);
    if (t.military && A > 36) out.push("For active-duty servicemembers and their dependents, the Military Lending Act caps the cost at 36% a year, counting most fees, and a loan that breaks the law is void (10 U.S.C. § 987). It also bars car title loans and forced bank withdrawals as a condition of the loan. Contact your base legal assistance office.");
    if (t.licensed === "no") out.push("A lender without the license your state requires may be unable to collect, or the loan may be void, depending on the state. Report it to your state's financial regulator.");
    if (t.licensed === "unknown") out.push("Check whether the lender holds a license in your state: search it on NMLS Consumer Access or your state financial regulator's license lookup.");
    if (t.online && t.licensed !== "yes") out.push("Online lenders sometimes claim they don't have to follow your state's law. Many states disagree: your state's law often applies to a loan made to you there.");
    if (t.kind === "title") out.push("With a title loan the lender can take the car if you fall behind. Open Car repossession for your rights before and after a repossession.");
    if (t.nextPullOn && !t.stopPaymentOn && S >= today) out.push(`To stop the pull on ${t.nextPullOn}, tell your bank by ${longDate(S)} (at least three business days before). Tell the lender in writing too that you revoke the permission to take money from your account.`);
    if (t.revokedOn && !t.stopPaymentOn) out.push("You revoked the permission with the lender; also send the stop-payment request to your bank so it can refuse the pull. The bank may charge a fee.");
    if (T.failedInARow >= 2) out.push(`${T.failedInARow} pulls in a row have bounced. Under the CFPB's payday rule, the lender generally can't try again without your new permission. Log any further attempts and include them in a complaint.`);
    if (t.rollovers >= 3) out.push(`It has rolled over ${t.rollovers} times. Many states limit rollovers or require the lender to offer an extended payment plan at no extra cost: ask for one in writing.`);
    if (T.fees > t.amount && t.amount) out.push(`Fees so far (${money(T.fees)}) are more than you borrowed (${money(t.amount)}).`);
    out.push("Stopping payments doesn't cancel the debt. The lender can still try to collect it in other ways, but it can't threaten jail or charges it can't bring.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sig = name => p(`${esc(name) || "[your name]"}`);
  function revokeHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return p(`To: ${esc(t.lender) || "[lender]"}`) + p(`Re: Loan${t.takenOn ? ` taken ${longDate(t.takenOn)}` : ""}`)
      + p(`I revoke any permission I gave you to take money from my ${t.bank ? `account at ${esc(t.bank)}` : "bank account"}${t.account ? ` ending ${esc(t.account)}` : ""}, by ACH, check, debit card or remotely created check. Do not make any further withdrawal attempts.`)
      + p("Please send all further communication about this loan to me in writing at the address above, and send me a payment history showing each payment, fee and withdrawal attempt.") + sig(name);
  }
  function stopHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return p(`To: ${esc(t.bank) || "[my bank or credit union]"}`) + p(`Re: Stop payment, account ending ${esc(t.account) || "[last 4]"}`)
      + p(`Please stop all payments to ${esc(t.lender) || "[lender]"} from my account${t.nextPullOn ? `, starting with the one scheduled for ${longDate(t.nextPullOn)}` : ""}. I have revoked my authorization with the lender${t.revokedOn ? ` on ${longDate(t.revokedOn)}` : ""}.`)
      + p("This is notice under 12 C.F.R. § 1005.10(c). Please treat any later withdrawal by this lender as unauthorized.") + sig(name);
  }
  function planHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return p(`To: ${esc(t.lender) || "[lender]"}`) + p("Re: Request for an extended payment plan")
      + p(`I can't pay the full balance when due. I ask for an extended payment plan${t.state ? ` as ${esc(t.state)} law may require` : ""}, with no additional fees, in equal payments on my paydays. Please send the plan terms in writing.`) + sig(name);
  }
  function complaintHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), T = totals(caseData), A = apr(caseData);
    return p("<strong>Complaint summary</strong>") + p(`Send to: your state's financial regulator${t.state ? ` (${esc(t.state)})` : ""} and the Consumer Financial Protection Bureau (consumerfinance.gov/complaint)${t.military ? "; servicemembers can also use the CFPB's Office of Servicemember Affairs and base legal assistance" : ""}.`)
      + `<ul><li>Consumer: ${esc(name) || "[your name]"}</li><li>Lender: ${esc(t.lender) || "[name]"}${t.online ? " (online)" : ""}; licensed in my state: ${esc(LICENSED[t.licensed].toLowerCase())}</li><li>Loan: ${esc(KINDS[t.kind])}, ${t.amount ? money(t.amount) : "[amount]"}${t.takenOn ? `, taken ${longDate(t.takenOn)}` : ""}${A ? `, about ${A}% APR` : ""}</li><li>Rollovers: ${t.rollovers}; fees so far ${money(T.fees)}; paid ${money(T.paid)}</li>${T.failed ? `<li>Withdrawal attempts that bounced: ${T.failed}</li>` : ""}${t.revokedOn ? `<li>I revoked the withdrawal permission on ${longDate(t.revokedOn)}</li>` : ""}${t.military ? "<li>I am a covered servicemember or dependent (Military Lending Act)</li>" : ""}</ul>`
      + p("What I want: the withdrawals stopped, unlawful fees refunded, and an answer in writing.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.paydayLoan) return [];
    const t = read(caseData), S = stopBy(caseData), out = [];
    if (S && !t.stopPaymentOn && S >= today) out.push({ id: "pdl-stop", type: "filing", kind: "payday-loan", title: `Stop the ${t.lender || "lender"} pull on ${t.nextPullOn}: tell the bank`, due: S, rule: "12 C.F.R. § 1005.10(c): three business days before the payment", steps: ["Send the stop-payment request to the bank, and the revocation to the lender."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { KINDS, LICENSED, TYPES, read, set, addEntry, removeEntry, apr, totals, stopBy, warnings, revokeHtml, stopHtml, planHtml, complaintHtml, deadlineEntries, money };
});
