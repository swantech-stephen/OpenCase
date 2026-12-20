// Loan and mortgage statements (#1213): read a monthly statement into its date, due date, amount due, the payment
// received and how it was split (principal, interest, escrow, fees, unapplied), the principal and escrow balances,
// late fees and past due, each with the words on the page. Lines several up by month and points out what doesn't
// follow: a payment not fully applied, a principal balance that went up or fell by a different amount than the
// principal paid, a late fee after a payment received by the due date, an escrow payment that changed, other fees to
// check against the loan papers. Months go to Loans; the points become errors for a notice of error in Mortgage
// servicer errors. These are things to check, not findings. Pure logic: shared with Node tests.
//   caseData.loanStatements = [{ id: ST1, loanId, exhibitUid, cite, readBy, fields, quotes }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LoanStatements = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const str = v => (v == null ? "" : String(v));
  const one = (v, max = 200) => str(v).replace(/\s+/g, " ").trim().slice(0, max);
  const arr = v => (Array.isArray(v) ? v : []);
  const norm = v => str(v).toLowerCase().replace(/[^a-z0-9$]+/g, " ").trim();
  const cents = v => { if (v == null || v === "") return null; const neg = /^\s*\(.*\)\s*$|^\s*-/.test(str(v)); const n = Number(str(v).replace(/[$,\s()-]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) * (neg ? -1 : 1) : null; };
  const money = c => (c == null ? "" : `${c < 0 ? "-" : ""}$${(Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function isoDate(v) {
    const s = one(v);
    let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/); if (m) return m[0];
    m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/); if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    m = s.match(/\b([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/); if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    return "";
  }
  const DATE = "(\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}|\\d{4}-\\d{2}-\\d{2}|[A-Za-z]{3,9}\\.?\\s+\\d{1,2},?\\s+\\d{4})";
  const AMT = "(\\(?-?\\$\\s?\\d[\\d,]*(?:\\.\\d{2})?\\)?|\\(?-?\\d[\\d,]*\\.\\d{2}\\)?)";
  const sp = "[^\\n$\\d]{0,40}?";
  const M = (label, k) => [k, new RegExp(`\\b(?:${label})\\b${sp}${AMT}`, "i"), m => cents(m[1])];
  const D = (label, k) => [k, new RegExp(`\\b(?:${label})\\b\\s*:?\\s*${DATE}`, "i"), m => isoDate(m[1])];

  // Order matters: more specific labels first. [field, pattern, take]
  const FIELDS = [
    D("statement\\s+date|statement\\s+closing\\s+date|date\\s+of\\s+(?:this\\s+)?statement", "statementDate"),
    D("payment\\s+due\\s+date|due\\s+date", "dueDate"),
    D("payment\\s+received\\s+(?:on|date)|received\\s+on|date\\s+received", "receivedOn"),
    M("total\\s+amount\\s+due|amount\\s+due", "amountDue"),
    M("payment\\s+received|total\\s+payment\\s+received|payments?\\s+received\\s+since\\s+last\\s+statement", "paymentReceived"),
    M("applied\\s+to\\s+principal|principal\\s+paid|paid\\s+to\\s+principal|principal\\s+portion", "toPrincipal"),
    M("applied\\s+to\\s+interest|interest\\s+paid|paid\\s+to\\s+interest|interest\\s+portion", "toInterest"),
    M("applied\\s+to\\s+escrow|escrow\\s+paid|paid\\s+to\\s+escrow|escrow\\s+(?:\\(taxes\\s+and\\s+insurance\\)\\s+)?portion", "toEscrow"),
    M("applied\\s+to\\s+fees|fees\\s+paid|paid\\s+to\\s+fees", "toFees"),
    M("unapplied\\s+funds|suspense(?:\\s+balance)?|partial\\s+payments?\\s+\\(unapplied\\)", "unapplied"),
    M("(?:outstanding|unpaid)\\s+principal(?:\\s+balance)?|principal\\s+balance", "principal"),
    M("escrow\\s+balance", "escrowBalance"),
    M("monthly\\s+escrow\\s+(?:payment|amount)|escrow\\s+payment", "escrowPayment"),
    M("late\\s+(?:fee|charge)s?(?:\\s+(?:charged|assessed))?", "lateFee"),
    M("(?:other\\s+)?fees\\s+(?:and\\s+charges\\s+)?(?:charged|assessed)|fees\\s+and\\s+charges", "otherFees"),
    M("past\\s+due\\s+(?:amount|payments?)|overdue\\s+(?:amount|payments?)|past\\s+due", "pastDue")
  ];
  const lineAt = (text, m) => text.slice(text.lastIndexOf("\n", m.index) + 1, (text.indexOf("\n", m.index + m[0].length) + 1 || text.length + 1) - 1);

  /** pages [{ text, cite }] → { fields, quotes } */
  function readText(pages) {
    const out = { fields: {}, quotes: {} };
    arr(pages).forEach((p, i) => {
      const text = str(p.text), cite = p.cite || `Pg ${i + 1}`;
      for (const [k, re, take] of FIELDS) {
        if (out.fields[k] != null && out.fields[k] !== "") continue;
        const m = text.match(re); if (!m) continue;
        const v = take(m); if (v == null || v === "" || Number.isNaN(v)) continue;
        out.fields[k] = typeof v === "number" && k !== "unapplied" ? Math.abs(v) : v;
        out.quotes[k] = { quote: one(lineAt(text, m), 200), cite };
      }
      if (!out.fields.loanNumber) { const m = text.match(/\b(?:loan|account)\s*(?:number|no\.?|#)\s*:?\s*([*Xx•\-\s]*\d[\d*Xx•\-\s]{2,24})/i); if (m) { const d = m[1].replace(/\D/g, ""); if (d.length >= 4) { out.fields.loanNumber = d.slice(-4); out.quotes.loanNumber = { quote: one(lineAt(text, m), 200), cite }; } } }
    });
    if (out.fields.statementDate == null) { const p = arr(pages)[0]; const m = p && str(p.text).slice(0, 500).match(new RegExp(DATE)); if (m && isoDate(m[1])) { out.fields.statementDate = isoDate(m[1]); out.quotes.statementDate = { quote: one(lineAt(str(p.text), m), 200), cite: p.cite || "Pg 1" }; } }
    return out;
  }

  const MONEY_F = ["amountDue", "paymentReceived", "toPrincipal", "toInterest", "toEscrow", "toFees", "unapplied", "principal", "escrowBalance", "escrowPayment", "lateFee", "otherFees", "pastDue"];
  const DATE_F = ["statementDate", "dueDate", "receivedOn"];
  const LABELS = { statementDate: "Statement date", dueDate: "Payment due", amountDue: "Amount due", receivedOn: "Payment received on", paymentReceived: "Payment received",
    toPrincipal: "To principal", toInterest: "To interest", toEscrow: "To escrow", toFees: "To fees", unapplied: "Unapplied (suspense)", principal: "Principal balance",
    escrowBalance: "Escrow balance", escrowPayment: "Escrow payment", lateFee: "Late fee", otherFees: "Other fees", pastDue: "Past due", loanNumber: "Loan (last 4)" };
  const show = (k, v) => (MONEY_F.includes(k) ? money(v) : str(v));

  const SCHEMA = { type: "json_schema", json_schema: { name: "loan_statement", schema: { type: "object", properties: {
    ...Object.fromEntries([...MONEY_F, ...DATE_F, "loanNumber"].map(k => [k, { type: "string" }])),
    quotes: { type: "array", items: { type: "object", properties: { field: { type: "string" }, quote: { type: "string" }, page: { type: "number" } }, required: ["field", "quote"] } } },
    required: ["quotes"] } } };
  function messages(pages) {
    const body = arr(pages).map((p, i) => `[Page ${i + 1}]\n${str(p.text).slice(0, 6000)}`).join("\n\n").slice(0, 16000);
    return [{ role: "system", content: `Read this loan or mortgage statement. Fill only what is printed: ${Object.entries(LABELS).map(([k, l]) => `${k} (${l})`).join(", ")}. Dates as YYYY-MM-DD, amounts as printed. For each field you fill add a quote: the exact words from the page and the page number. Reply with JSON only.` },
      { role: "user", content: body }];
  }
  function fromModel(p, pages) {
    const out = { fields: {}, quotes: {} };
    if (!p || typeof p !== "object") return out;
    const quotes = arr(p.quotes);
    for (const k of [...MONEY_F, ...DATE_F, "loanNumber"]) {
      let v = p[k];
      if (MONEY_F.includes(k)) { v = cents(v); if (v != null && k !== "unapplied") v = Math.abs(v); } else if (DATE_F.includes(k)) v = isoDate(v); else { const d = str(v).replace(/\D/g, ""); v = d.length >= 4 ? d.slice(-4) : ""; }
      if (v == null || v === "") continue;
      const q = quotes.find(x => x && x.field === k); if (!q) continue;
      const n = norm(q.quote); if (n.length < 4) continue;
      const i = [(q.page || 0) - 1, ...arr(pages).map((_, j) => j)].find(j => pages[j] && norm(pages[j].text).includes(n));
      if (i == null) continue;
      if (MONEY_F.includes(k) && !n.replace(/\s/g, "").includes(String(Math.floor(Math.abs(v) / 100)))) continue;
      out.fields[k] = v; out.quotes[k] = { quote: one(q.quote, 200), cite: pages[i].cite || "" };
    }
    return out;
  }
  function merge(text, model) {
    const out = { fields: { ...text.fields }, quotes: { ...text.quotes } };
    for (const k of Object.keys((model && model.fields) || {})) if (out.fields[k] == null || out.fields[k] === "") { out.fields[k] = model.fields[k]; out.quotes[k] = model.quotes[k]; }
    return out;
  }

  const list = (caseData, loanId) => (caseData && Array.isArray(caseData.loanStatements) ? caseData.loanStatements : []).filter(s => !loanId || s.loanId === loanId);
  function add(caseData, r, { loanId = "", exhibitUid = "", cite = "", readBy = "text" } = {}) {
    if (!caseData.loanStatements) caseData.loanStatements = [];
    const have = caseData.loanStatements.find(s => exhibitUid && s.exhibitUid === exhibitUid);
    const s = have || { id: `ST${caseData.loanStatements.reduce((m, x) => Math.max(m, Number(str(x.id).slice(2)) || 0), 0) + 1}` };
    Object.assign(s, { loanId, exhibitUid, cite, readBy, fields: { ...r.fields }, quotes: { ...r.quotes } });
    if (!have) caseData.loanStatements.push(s);
    return { statement: s, added: !have };
  }
  function remove(caseData, id) { const i = list(caseData).findIndex(s => s.id === id); if (i < 0) return { error: `No statement ${id}.` }; return { statement: caseData.loanStatements.splice(i, 1)[0] }; }

  /**
   * Statements in month order and what doesn't follow from one to the next:
   * { rows: [statement], points: [{ id, statementId, month, kind (MortgageServicer kind), what, amount (cents), on }] }
   */
  function lineUp(statements) {
    const rows = arr(statements).filter(s => s && s.fields).slice().sort((a, b) => str(a.fields.statementDate || a.fields.dueDate).localeCompare(str(b.fields.statementDate || b.fields.dueDate)));
    const points = [];
    const at = s => s.fields.statementDate || s.fields.dueDate || s.cite;
    const push = (s, kind, what, amount) => points.push({ id: `${s.id}-${points.length + 1}`, statementId: s.id, month: at(s), on: s.fields.receivedOn || s.fields.statementDate || "", kind, what, amount: amount || 0 });
    rows.forEach((s, i) => {
      const f = s.fields, prev = i > 0 ? rows[i - 1].fields : null, cite = s.cite ? ` (${s.cite})` : "";
      const split = ["toPrincipal", "toInterest", "toEscrow", "toFees"].reduce((t, k) => t + (f[k] || 0), 0);
      if (f.paymentReceived && split && f.paymentReceived - split > 100)
        push(s, "applied", `On the statement dated ${at(s)}${cite}, a payment of ${money(f.paymentReceived)} was received but only ${money(split)} was applied to principal, interest, escrow and fees${f.unapplied ? `; ${money(Math.abs(f.unapplied))} is shown as unapplied or in suspense` : ""}. The other ${money(f.paymentReceived - split)} wasn't applied to the loan.`, f.paymentReceived - split);
      if (prev && prev.principal != null && f.principal != null) {
        if (f.principal - prev.principal > 100) push(s, "applied", `The principal balance went up from ${money(prev.principal)} to ${money(f.principal)} on the statement dated ${at(s)}${cite}.`, f.principal - prev.principal);
        else if (f.toPrincipal != null && Math.abs((prev.principal - f.principal) - f.toPrincipal) > 100)
          push(s, "applied", `On the statement dated ${at(s)}${cite}, ${money(f.toPrincipal)} was applied to principal, but the principal balance fell by ${money(prev.principal - f.principal)} (from ${money(prev.principal)} to ${money(f.principal)}).`, Math.abs((prev.principal - f.principal) - f.toPrincipal));
      }
      if (f.lateFee && f.receivedOn && prev && prev.dueDate && f.receivedOn <= prev.dueDate)
        push(s, "fees", `A late fee of ${money(f.lateFee)} was charged on the statement dated ${at(s)}${cite}, though the payment was received on ${f.receivedOn}, by the ${prev.dueDate} due date.`, f.lateFee);
      if (prev && prev.escrowPayment != null && f.escrowPayment != null && Math.abs(f.escrowPayment - prev.escrowPayment) > 100)
        push(s, "escrow", `The escrow payment changed from ${money(prev.escrowPayment)} to ${money(f.escrowPayment)} on the statement dated ${at(s)}${cite}. Check that an escrow analysis was sent explaining it.`, Math.abs(f.escrowPayment - prev.escrowPayment));
      if (f.otherFees) push(s, "fees", `Fees of ${money(f.otherFees)} were charged on the statement dated ${at(s)}${cite}. Check that the note or mortgage allows them.`, f.otherFees);
    });
    return { rows, points };
  }

  /** Payments to the loan in Loans: [{ on, amount (cents), balance (cents) }] from statements with a payment */
  const payments = statements => lineUp(statements).rows.filter(s => s.fields.paymentReceived).map(s => ({ on: s.fields.receivedOn || s.fields.statementDate || "", amount: s.fields.paymentReceived, balance: s.fields.principal != null ? s.fields.principal : null })).filter(p => p.on);

  /** Adds statement payments a loan in Loans doesn't have yet, and its balance from the latest statement: { added, balance } */
  function toLoan(caseData, loanId) {
    const loan = (caseData && Array.isArray(caseData.loans) ? caseData.loans : []).find(l => l.id === loanId);
    if (!loan) return { error: `No loan ${loanId}.` };
    const rows = lineUp(list(caseData, loanId)).rows;
    if (!rows.length) return { error: "Read the loan's statements first." };
    if (!Array.isArray(loan.paid)) loan.paid = [];
    let added = 0;
    for (const p of payments(rows)) if (!loan.paid.some(x => x.on === p.on && x.amount === p.amount)) { loan.paid.push({ on: p.on, amount: p.amount }); added++; }
    loan.paid.sort((a, b) => str(a.on).localeCompare(str(b.on)));
    const last = rows.slice().reverse().find(s => s.fields.principal != null);
    if (last && (!loan.balanceAsOf || str(last.fields.statementDate) >= loan.balanceAsOf)) { loan.balance = last.fields.principal; loan.balanceAsOf = last.fields.statementDate || loan.balanceAsOf; }
    return { added, balance: loan.balance, loan };
  }

  const looksLike = text => /\b(principal|escrow)\b/i.test(str(text)) && /\b(amount\s+due|payment\s+due|due\s+date)\b/i.test(str(text)) && /\b(statement|mortgage|loan)\b/i.test(str(text));

  return { readText, SCHEMA, messages, fromModel, merge, LABELS, MONEY_F, DATE_F, show, list, add, remove, lineUp, payments, toLoan, looksLike, money, cents, isoDate };
});
