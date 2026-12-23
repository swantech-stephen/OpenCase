// Loans and what you owe (#1126, part of #1071): every loan or line of credit in one list (mortgage, farm operating
// loan, equipment note, vehicle loan, line of credit, personal loan): lender, number, the note as an exhibit, balance
// and as-of date, rate, payment and how often, next payment date, maturity, collateral, and the reports the lender
// asks for (a yearly financial statement, a borrowing base, proof of insurance) with their due dates. Payments and
// reports feed the deadline list. It keeps what the person entered and estimates payments left from the numbers;
// it gives no advice about borrowing or paying. Pure logic: shared with Node tests.
//   caseData.loans = [{ id: LN1, kind, lender, number, contact, noteUid, original, balance, balanceAsOf, rate, payment,
//                       every (months), nextDue, maturity, collateral, notes, paidOff, reports: [{ id, what, due, every, done }],
//                       paid: [{ on, amount }] }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Loans = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const KINDS = { mortgage: "Mortgage", operating: "Operating loan", equipment: "Equipment loan", vehicle: "Vehicle loan", line: "Line of credit", land: "Land loan", personal: "Personal loan", student: "Student loan", business: "Business loan", other: "Other" };
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const clean = (v, n = 160) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  const date = v => (ISO.test(String(v || "")) ? String(v) : "");
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  /** Dollars in (number or "$1,200.50") → cents */
  const cents = v => { const n = typeof v === "number" ? v : Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const money = c => `$${(Math.round(Number(c) || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const addMonths = (iso, n) => { const [y, m, d] = iso.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1)), last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(d, last)); return t.toISOString().slice(0, 10); };
  const mask = s => { const t = clean(s); return t.length > 4 ? `…${t.slice(-4)}` : t; };

  const list = caseData => (caseData && Array.isArray(caseData.loans) ? caseData.loans : []).filter(l => l && l.id);
  const active = l => !l.paidOff;
  const nameOf = l => `${KINDS[l.kind] || "Loan"} (${l.lender}${l.number ? ` ${mask(l.number)}` : ""})`;

  function fields(input, base) {
    const o = { ...base };
    if ("kind" in input) o.kind = KINDS[input.kind] ? input.kind : "other";
    for (const k of ["lender", "number", "contact", "collateral", "noteUid"]) if (k in input) o[k] = clean(input[k], k === "collateral" ? 300 : 140);
    if ("notes" in input) o.notes = String(input.notes == null ? "" : input.notes).trim().slice(0, 1500);
    for (const k of ["original", "balance", "payment"]) if (k in input) o[k] = cents(input[k]);
    if ("rate" in input) { const r = Number(String(input.rate == null ? "" : input.rate).replace(/[%\s]/g, "")); o.rate = Number.isFinite(r) && r >= 0 && r < 100 ? Math.round(r * 1000) / 1000 : 0; }
    if ("every" in input) o.every = [0, 1, 3, 6, 12].includes(Number(input.every)) ? Number(input.every) : 1;
    for (const k of ["balanceAsOf", "nextDue", "maturity", "paidOff"]) if (k in input) o[k] = date(input[k]);
    return o;
  }
  function badDates(input) { for (const k of ["balanceAsOf", "nextDue", "maturity", "paidOff"]) if (input[k] && !date(input[k])) return `${k} should be YYYY-MM-DD.`; return ""; }

  /** Adds a loan: { kind, lender, number, contact, original, balance, balanceAsOf, rate (%), payment, every (months), nextDue, maturity, collateral, notes } (money in dollars) */
  function add(caseData, input = {}) {
    const bad = badDates(input); if (bad) return { error: bad };
    const l = fields({ every: 1, ...input }, { kind: "other", lender: "", number: "", contact: "", noteUid: "", original: 0, balance: 0, balanceAsOf: "", rate: 0, payment: 0, every: 1, nextDue: "", maturity: "", collateral: "", notes: "", paidOff: "" });
    if (!l.lender) return { error: "Give the lender's name." };
    if (!Array.isArray(caseData.loans)) caseData.loans = [];
    const id = "LN" + (caseData.loans.reduce((m, x) => Math.max(m, Number(String(x && x.id).slice(2)) || 0), 0) + 1);
    const loan = { id, ...l, reports: [], paid: [] };
    caseData.loans.push(loan);
    return { loan };
  }
  function update(caseData, id, patch = {}) {
    const l = list(caseData).find(x => x.id === id); if (!l) return { error: `No loan ${id}.` };
    const bad = badDates(patch); if (bad) return { error: bad };
    const next = fields(patch, l);
    if (!next.lender) return { error: "The loan needs a lender's name." };
    Object.assign(l, next);
    return { loan: l };
  }
  function remove(caseData, id) {
    const n = list(caseData).length;
    caseData.loans = list(caseData).filter(x => x.id !== id);
    return caseData.loans.length < n ? { ok: true } : { error: `No loan ${id}.` };
  }

  /** Records a payment: moves the next due date on one term and, if given, the new balance (dollars) */
  function paid(caseData, id, { on = todayIso(), amount, balance } = {}) {
    const l = list(caseData).find(x => x.id === id); if (!l) return { error: `No loan ${id}.` };
    if (!date(on)) return { error: "Enter the date you paid (YYYY-MM-DD)." };
    if (!Array.isArray(l.paid)) l.paid = [];
    l.paid.push({ on, amount: cents(amount != null ? amount : l.payment / 100) });
    if (l.nextDue && l.every) l.nextDue = addMonths(l.nextDue, l.every);
    if (balance != null && balance !== "") { l.balance = cents(balance); l.balanceAsOf = on; }
    return { loan: l };
  }

  /** A report the lender asks for: { what, due, every (months, 0 = once) } */
  function addReport(caseData, id, { what, due, every = 12 } = {}) {
    const l = list(caseData).find(x => x.id === id); if (!l) return { error: `No loan ${id}.` };
    if (!clean(what)) return { error: "Say what the lender asks for, like a yearly financial statement." };
    if (!date(due)) return { error: "Enter when it's due (YYYY-MM-DD)." };
    if (!Array.isArray(l.reports)) l.reports = [];
    const r = { id: `${l.id}R${l.reports.reduce((m, x) => Math.max(m, Number(String(x.id).split("R").pop()) || 0), 0) + 1}`, what: clean(what, 200), due, every: [0, 1, 3, 6, 12].includes(Number(every)) ? Number(every) : 12, done: "" };
    l.reports.push(r);
    return { report: r };
  }
  /** Marks a report sent; a repeating one moves to its next due date */
  function reportSent(caseData, id, reportId, on = todayIso()) {
    const l = list(caseData).find(x => x.id === id); if (!l) return { error: `No loan ${id}.` };
    const r = (l.reports || []).find(x => x.id === reportId); if (!r) return { error: `No report ${reportId}.` };
    if (r.every) r.due = addMonths(r.due, r.every); else r.done = date(on) || todayIso();
    return { report: r };
  }

  /** Payments left at this balance, rate and payment (an estimate from the numbers entered); null if it can't tell */
  function paymentsLeft(l) {
    if (!l.balance || !l.payment || !l.every) return null;
    const r = (l.rate / 100) * (l.every / 12);
    if (!r) return Math.ceil(l.balance / l.payment);
    if (l.payment <= l.balance * r) return Infinity;
    return Math.ceil(-Math.log(1 - (r * l.balance) / l.payment) / Math.log(1 + r));
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const out = [];
    for (const l of list(caseData).filter(active)) {
      const name = nameOf(l);
      if (!l.noteUid) out.push(`${name}: add the note or loan agreement. It has the terms, the default rules and what the collateral is.`);
      if (l.nextDue && l.nextDue < today) out.push(`${name}: the payment due ${l.nextDue} isn't marked paid.`);
      else if (l.nextDue && l.nextDue <= addDays(today, 10)) out.push(`${name}: payment due ${l.nextDue}${l.payment ? ` (${money(l.payment)})` : ""}.`);
      if (l.maturity && l.maturity >= today && l.maturity <= addDays(today, 180)) out.push(`${name}: comes due in full ${l.maturity}${l.kind === "operating" || l.kind === "line" ? ". Ask the lender about renewing it before then" : ""}.`);
      if (l.balanceAsOf && l.balanceAsOf < addDays(today, -120)) out.push(`${name}: the balance is from ${l.balanceAsOf}. Enter it from a recent statement.`);
      if (paymentsLeft(l) === Infinity) out.push(`${name}: at this rate the payment doesn't cover the interest, so the balance won't go down. Check the numbers against a statement.`);
      for (const r of (l.reports || []).filter(r => !r.done)) {
        if (r.due < today) out.push(`${name}: ${r.what} was due ${r.due}.`);
        else if (r.due <= addDays(today, 30)) out.push(`${name}: ${r.what} due ${r.due}.`);
      }
    }
    return out;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    for (const l of list(caseData).filter(active)) {
      const name = nameOf(l);
      if (l.nextDue && l.nextDue >= addDays(today, -30)) out.push({ type: "deadline", kind: "loans", id: `ln-pay-${l.id}`, title: `Loan payment: ${name}`, due: l.nextDue, servedOn: "", method: "", count: 1, done: false,
        rule: `${l.payment ? `${money(l.payment)} ` : ""}every ${l.every || "?"} month${l.every === 1 ? "" : "s"}`, steps: ["Pay it, then press Paid in Records → Loans and debts so the next date moves on."] });
      if (l.maturity && l.maturity >= today) out.push({ type: "deadline", kind: "loans", id: `ln-mature-${l.id}`, title: `Loan comes due in full: ${name}`, due: l.maturity, servedOn: "", method: "", count: 1, done: false, rule: "Maturity date in the note", steps: ["Read the note for what happens at maturity.", "Talk to the lender well before about renewing or paying it off."] });
      for (const r of (l.reports || []).filter(r => !r.done)) out.push({ type: "deadline", kind: "loans", id: `ln-rep-${r.id}`, title: `For the lender: ${r.what} (${l.lender})`, due: r.due, servedOn: "", method: "", count: 1, done: false, rule: r.every ? `Every ${r.every} month${r.every === 1 ? "" : "s"}` : "Once", steps: ["Send it, then press Sent in Records → Loans and debts."] });
    }
    return out;
  }

  function totals(caseData) {
    const ls = list(caseData).filter(active), monthly = l => (l.every ? Math.round(l.payment / l.every) : 0);
    return { loans: ls.length, owed: ls.reduce((s, l) => s + (l.balance || 0), 0), perMonth: ls.reduce((s, l) => s + monthly(l), 0) };
  }

  /** One page listing every loan, for a lender meeting, a family member or a lawyer */
  function summaryHtml(caseData, { full = false } = {}) {
    const ls = list(caseData).filter(active), t = totals(caseData), num = n => (full ? esc(n) : esc(mask(n)));
    let h = `<h2 style="text-align:center">Loans and what is owed</h2><p>${t.loans} loan${t.loans === 1 ? "" : "s"}; balances entered total ${money(t.owed)}; about ${money(t.perMonth)} a month in payments.</p>`;
    h += ls.length ? `<table border="1" cellpadding="4" style="border-collapse:collapse;width:100%"><tr><th>Loan</th><th>Balance</th><th>Rate</th><th>Payment</th><th>Next due</th><th>Matures</th><th>Collateral</th></tr>${ls.map(l => `<tr><td>${esc(KINDS[l.kind])}: ${esc(l.lender)}${l.number ? ` ${num(l.number)}` : ""}${l.contact ? `<br>${esc(l.contact)}` : ""}</td><td>${l.balance ? money(l.balance) : ""}${l.balanceAsOf ? `<br>as of ${esc(l.balanceAsOf)}` : ""}</td><td>${l.rate ? `${l.rate}%` : ""}</td><td>${l.payment ? `${money(l.payment)} every ${l.every} mo` : ""}</td><td>${esc(l.nextDue)}</td><td>${esc(l.maturity)}</td><td>${esc(l.collateral)}</td></tr>`).join("")}</table>` : "<p>No loans entered.</p>";
    h += `<p style="font-size:9pt">From the numbers entered; the lender's statement controls.</p>`;
    return h;
  }

  function summaryText(caseData, opts) {
    const t = totals(caseData), w = warnings(caseData, opts);
    return `${t.loans} loan${t.loans === 1 ? "" : "s"}, ${money(t.owed)} owed, about ${money(t.perMonth)} a month${w.length ? `. ${w.length} to check: ${w.slice(0, 4).join(" ")}` : "."}`;
  }

  return { KINDS, list, add, update, remove, paid, addReport, reportSent, paymentsLeft, warnings, deadlineEntries, totals, summaryHtml, summaryText, money, mask };
});
