// Overdraft and bank fees (#1019): banks charge overdraft, NSF and returned-item fees, sometimes several times for one
// payment that the merchant re-presented, several in one day, or on debit card and ATM transactions the customer never
// opted into overdraft coverage for (Regulation E, 12 CFR 1005.17). Keeps the bank, account and opt-in status, each
// fee F1.. (date, amount, type, the transaction behind it, channel, the statement it was on, whether it was re-presented,
// disputed and refunded), documents (exhibits), and flags fees without an opt-in, repeat fees on one payment, many fees
// in one day and the 60-day error window. Drafts a refund request, a Regulation E error notice and a CFPB complaint.
//
//   caseData.overdraftFees = { bank, account, optIn, fees: [{ id, date, amount, type, merchant, txnAmount, channel,
//     statementOn, disputedOn, refunded }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.OverdraftFees) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OverdraftFees = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const TYPES = { overdraft: "Overdraft fee", nsf: "NSF or returned-item fee", extended: "Extended or sustained overdraft fee", transfer: "Overdraft transfer fee", other: "Other fee" };
  const CHANNELS = { debit: "Debit card purchase", atm: "ATM withdrawal", check: "Check", ach: "Automatic payment (ACH)", other: "Other" };
  const OPT_IN = { "": "Not sure", yes: "Yes, I opted in", no: "No, I never opted in" };
  const ERROR_DAYS = 60, NEAR = 10, REPLY_DAYS = 10, MANY = 3;
  const ELECTRONIC = ["debit", "atm", "ach"];
  const TAG = "overdraft-fees";

  function read(caseData) {
    const t = caseData && caseData.overdraftFees && typeof caseData.overdraftFees === "object" ? caseData.overdraftFees : {};
    return { bank: str(t.bank), account: str(t.account), optIn: OPT_IN[t.optIn] ? t.optIn : "",
      fees: (Array.isArray(t.fees) ? t.fees : []).filter(x => x && x.id).map(x => ({ id: str(x.id), date: date(x.date), amount: stored(x.amount), type: TYPES[x.type] ? x.type : "overdraft",
        merchant: str(x.merchant), txnAmount: stored(x.txnAmount), channel: CHANNELS[x.channel] ? x.channel : "other", statementOn: date(x.statementOn), disputedOn: date(x.disputedOn), refunded: stored(x.refunded) }))
        .sort((a, b) => (a.date || "9").localeCompare(b.date || "9") || a.id.localeCompare(b.id, undefined, { numeric: true })),
      docs: uids(t.docs) };
  }
  const save = (caseData, t) => { caseData.overdraftFees = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    if ("optIn" in f && str(f.optIn) && !OPT_IN[f.optIn]) return { error: "optIn is yes, no or blank." };
    for (const k of ["bank", "account", "optIn"]) if (k in f) t[k] = str(f[k]);
    if (t.account && /\d{6,}/.test(t.account)) t.account = `…${t.account.replace(/\D/g, "").slice(-4)}`;
    return { record: save(caseData, t) };
  }
  function check(f) {
    for (const k of ["date", "statementOn", "disputedOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    if ("type" in f && str(f.type) && !TYPES[f.type]) return `type is one of ${Object.keys(TYPES).join(", ")}.`;
    if ("channel" in f && str(f.channel) && !CHANNELS[f.channel]) return `channel is one of ${Object.keys(CHANNELS).join(", ")}.`;
    return "";
  }
  function apply(x, f) {
    for (const k of ["date", "merchant", "statementOn", "disputedOn"]) if (k in f) x[k] = str(f[k]);
    if ("type" in f) x.type = str(f.type) || "overdraft";
    if ("channel" in f) x.channel = str(f.channel) || "other";
    for (const k of ["amount", "txnAmount", "refunded"]) if (k in f) x[k] = dollars(f[k]);
  }
  function addFee(caseData, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    if (!str(f.date)) return { error: "Enter the fee date." };
    if (!dollars(f.amount)) return { error: "Enter the fee amount." };
    const t = read(caseData), x = { id: `F${t.fees.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, date: "", amount: 0, type: "overdraft", merchant: "", txnAmount: 0, channel: "other", statementOn: "", disputedOn: "", refunded: 0 };
    apply(x, f); t.fees.push(x); save(caseData, t); return { item: x };
  }
  function updateFee(caseData, id, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), x = t.fees.find(y => y.id === id); if (!x) return { error: `No fee ${id}.` };
    apply(x, f); save(caseData, t); return { item: x };
  }
  function removeFee(caseData, id) {
    const t = read(caseData), n = t.fees.length;
    t.fees = t.fees.filter(y => y.id !== id);
    if (t.fees.length === n) return { error: `No fee ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), unrefunded = x => x.amount > x.refunded;
    const noOptIn = t.optIn === "no" ? t.fees.filter(x => ["overdraft", "extended"].includes(x.type) && ["debit", "atm"].includes(x.channel) && unrefunded(x)).map(x => x.id) : [];
    // The same payee and amount fee'd more than once: a re-presented item
    const groups = {};
    for (const x of t.fees) if (x.merchant && x.txnAmount) (groups[`${x.merchant.toLowerCase()}|${x.txnAmount}`] ||= []).push(x.id);
    const repeat = Object.values(groups).filter(g => g.length > 1);
    const days = {};
    for (const x of t.fees) if (x.date) (days[x.date] ||= []).push(x.id);
    const manyInDay = Object.entries(days).filter(([, g]) => g.length > MANY).map(([d, g]) => ({ date: d, ids: g }));
    const rows = t.fees.map(x => {
      const closes = x.statementOn && ELECTRONIC.includes(x.channel) ? addDays(x.statementOn, ERROR_DAYS) : "";
      const open = unrefunded(x) && !x.disputedOn;
      return { id: x.id, closes, near: open && !!closes && today <= closes && today >= addDays(closes, -NEAR), missed: open && !!closes && today > closes,
        replyBy: x.disputedOn ? addDays(x.disputedOn, REPLY_DAYS) : "", overdue: unrefunded(x) && !!x.disputedOn && today > addDays(x.disputedOn, REPLY_DAYS) };
    });
    const yearAgo = addDays(today, -365);
    const total = t.fees.reduce((s, x) => s + x.amount, 0), refunded = t.fees.reduce((s, x) => s + Math.min(x.refunded, x.amount), 0);
    return { rows, noOptIn, repeat, manyInDay, total, refunded, owed: total - refunded,
      lastYear: t.fees.filter(x => x.date >= yearAgo && x.date <= today).reduce((s, x) => s + x.amount, 0),
      near: rows.filter(r => r.near).map(r => r.id), missed: rows.filter(r => r.missed).map(r => r.id), overdue: rows.filter(r => r.overdue).map(r => r.id) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.fees.length) out.push("Add each fee from your statements: date, amount, type, and the payment behind it (payee, amount and how it was paid).");
    if (!t.optIn && t.fees.some(x => ["debit", "atm"].includes(x.channel))) out.push("Did you ever opt in to overdraft coverage for debit card and ATM transactions? Banks need your consent before charging overdraft fees on those. Ask the bank for a copy of your opt-in.");
    if (A.noOptIn.length) out.push(`${A.noOptIn.join(", ")}: overdraft fees on debit card or ATM transactions without an opt-in. Ask for a refund; a bank generally may not charge these without your consent (12 CFR 1005.17).`);
    for (const g of A.repeat) out.push(`${g.join(", ")}: more than one fee for the same payment, likely re-presented after it was returned. Ask the bank to refund the repeats.`);
    for (const d of A.manyInDay) out.push(`${d.ids.length} fees on ${longDate(d.date)}. Ask whether the bank posted transactions largest-first, and for a refund of all but one.`);
    if (A.near.length) out.push(`${A.near.join(", ")}: the 60-day window to report an electronic transfer error closes soon. Send the error notice now.`);
    if (A.missed.length) out.push(`${A.missed.join(", ")}: past 60 days from the statement. Ask for a courtesy refund anyway; many banks grant one.`);
    if (A.overdue.length) out.push(`${A.overdue.join(", ")}: no answer ${REPLY_DAYS} days after your dispute. For electronic transfers the bank usually must decide within 10 business days or give provisional credit; follow up and consider a CFPB complaint.`);
    out.push("Ask for a refund in writing, keep the statements, and turn off overdraft coverage if you don't want it.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, email]")}`);
  const line = x => `${longDate(x.date) || "[date]"}: ${esc(TYPES[x.type])} ${money(x.amount)}${x.merchant || x.txnAmount ? ` on ${esc(lower(CHANNELS[x.channel]))}${x.merchant ? ` to ${esc(x.merchant)}` : ""}${x.txnAmount ? ` for ${money(x.txnAmount)}` : ""}` : ""}${x.refunded ? ` (refunded ${money(x.refunded)})` : ""}`;
  const pick = (t, ids) => t.fees.filter(x => (ids && ids.length ? ids.includes(x.id) : x.amount > x.refunded));
  const head = (t, today, re) => p(longDate(today)) + p(`To: ${esc(t.bank) || "[bank]"}${t.account ? `, account ${esc(t.account)}` : ""}`) + p(`Re: ${re}`);
  function refundHtml(caseData, { ids = [], name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), list = pick(t, ids), sum = list.reduce((s, x) => s + x.amount - x.refunded, 0);
    const why = [A.noOptIn.length && "overdraft fees on debit card or ATM transactions I never opted in to", A.repeat.length && "repeat fees for the same payment", A.manyInDay.length && "several fees in one day"].filter(Boolean);
    return head(t, today, "Request to refund fees") + p("Please refund these fees:") + ul(list.length ? list.map(line) : ["[fees]"])
      + p(`Total: ${money(sum)}.${why.length ? ` They include ${why.join(", ")}.` : ""}`)
      + p(`Please also send me a copy of any overdraft opt-in on my account${t.optIn === "no" ? ", since I never agreed to one" : ""}, and answer in writing.`) + sign(name);
  }
  function errorHtml(caseData, { ids = [], name = "", today = todayIso() } = {}) {
    const t = read(caseData), list = pick(t, ids).filter(x => ELECTRONIC.includes(x.channel));
    return head(t, today, "Notice of error on electronic fund transfers (Regulation E)") + p("I believe these charges are errors on my account:") + ul(list.length ? list.map(x => `${line(x)}${x.statementOn ? `; statement of ${longDate(x.statementOn)}` : ""}`) : ["[charges]"])
      + p(`${t.optIn === "no" ? "I never opted in to overdraft coverage for one-time debit card or ATM transactions. " : ""}Please investigate, correct the errors, and send me the results and the documents you relied on.`) + sign(name);
  }
  function cfpbHtml(caseData, { ids = [], name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), list = pick(t, ids);
    return p(longDate(today)) + p("To: Consumer Financial Protection Bureau (consumerfinance.gov/complaint)") + p(`Re: ${esc(t.bank) || "[bank]"}: overdraft and returned-item fees`)
      + ul(list.length ? list.map(x => `${line(x)}${x.disputedOn ? `; disputed ${longDate(x.disputedOn)}` : ""}`) : ["[fees]"])
      + p(`Fees not refunded: ${money(A.owed)}. I asked the bank to refund them and it has not. I ask that the bank refund the fees and explain how they were charged.`) + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [], byStatement = {};
    for (const x of t.fees) { const r = A.rows.find(y => y.id === x.id); if (r.closes && !x.disputedOn && x.amount > x.refunded) (byStatement[r.closes] ||= []).push(x.id); }
    for (const [due, ids] of Object.entries(byStatement)) out.push({ id: `odf-error-${due}`, type: "deadline", kind: "overdraft-fees", title: `Report fee errors to ${t.bank || "the bank"} (${ids.join(", ")})`, due, rule: "60 days after the statement (12 CFR 1005.11)", steps: ["Send the error notice in writing; keep a copy."], servedOn: addDays(due, -ERROR_DAYS), method: "", count: ids.length, done: false });
    for (const x of t.fees) { const r = A.rows.find(y => y.id === x.id); if (x.disputedOn && x.amount > x.refunded) out.push({ id: `odf-${x.id}-reply`, type: "deadline", kind: "overdraft-fees", title: `${t.bank || "Bank"} answer on fee ${x.id}`, due: r.replyBy, rule: "About 10 business days for an electronic transfer error", steps: ["If there is no answer or credit, follow up and consider a CFPB complaint."], servedOn: x.disputedOn, method: "", count: 1, done: false }); }
    return out;
  }

  return { TYPES, CHANNELS, OPT_IN, TAG, read, set, addFee, updateFee, removeFee, attachDocs, analysis, warnings, refundHtml, errorHtml, cfpbHtml, deadlineEntries, money };
});
