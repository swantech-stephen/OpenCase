// To check (#1215): one list of every field a reader filled in (pay stubs, repair estimates, the lease, tax forms,
// notices, loan statements, utility bills, the rows of a statement that doesn't add up) that no person has checked against the page yet. A person marks a field
// right, or fixes it; either way the check is kept with the value it was checked at, so a field read again later is
// back on the list. A record its own area already confirmed (a confirmed pay stub, lease or tax form) counts as
// checked. Fields that start a deadline come first, then amounts. Pure logic, used by the page, the agent and tests.
//   caseData.toCheck = { "<kind>:<record id>:<key>": { how: "right"|"fixed", on, by, value } }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ToCheck = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const arr = v => (Array.isArray(v) ? v : []);
  const orders = () => (typeof module === "object" && module.exports ? require("./order-reader") : self.OrderReader);
  const money = c => (c == null || c === "" ? "" : `$${(Number(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  function cents(v) {
    if (v == null || str(v) === "") return null;
    const n = Number(str(v).replace(/[$,\s]/g, ""));
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : undefined;
  }
  function isoDate(v) {
    const s = str(v);
    if (!s) return "";
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
    if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    return undefined;
  }
  // Fields that start or set a deadline
  const DEADLINE = new Set(["dueDate", "deadline", "disconnectOn", "end", "noticeToEnd", "notice.date"]);

  /** Each area a reader fills: where its records are, which fields, and how to change one */
  const AREAS = [
    { kind: "paystub", area: "Hours and pay", open: "openPayStubs",
      records: c => arr(c && c.payStubs && c.payStubs.stubs).filter(s => s.status !== "confirmed"),
      fields: [["employer", "Employer", "text"], ["periodStart", "Period from", "date"], ["periodEnd", "Period to", "date"], ["payDate", "Pay date", "date"], ["hoursRegular", "Regular hours", "number"], ["hoursOvertime", "Overtime hours", "number"], ["rate", "Rate", "money"], ["gross", "Gross pay", "money"], ["net", "Net pay", "money"]],
      get: (r, k) => r[k], set: (r, k, v) => { r[k] = v; r.readBy = "person"; } },
    { kind: "estimate", area: "Repair estimates", open: "openRepairEstimates",
      records: c => arr(c && c.repairEstimates),
      fields: [["writer", "Written by", "text"], ["date", "Estimate date", "date"], ["subtotal", "Subtotal", "money"], ["tax", "Tax", "money"], ["total", "Total", "money"]],
      get: (r, k) => r[k], quote: (r, k) => (k === "total" ? r.totalQuote : ""), set: (r, k, v) => { r[k] = v; } },
    { kind: "lease", area: "My lease", open: "openLeaseTerms",
      records: c => (c && c.leaseTerms && typeof c.leaseTerms === "object" && !c.leaseTerms.confirmed ? [{ ...c.leaseTerms, id: "lease", _ref: c.leaseTerms }] : []),
      fields: [["landlord", "Landlord", "text"], ["tenant", "Tenant", "text"], ["address", "Address", "text"], ["start", "Starts", "date"], ["end", "Ends", "date"], ["rent", "Rent", "money"], ["dueDay", "Rent due on day", "number"], ["deposit", "Security deposit", "money"], ["noticeToEnd", "Notice to end (days)", "number"]],
      get: (r, k) => (r.terms && r.terms[k] ? r.terms[k].value : null), quote: (r, k) => (r.terms && r.terms[k] ? r.terms[k].quote : ""),
      set: (r, k, v) => { const t = r._ref.terms = r._ref.terms || {}; t[k] = { ...(t[k] || {}), value: v }; } },
    { kind: "taxform", area: "Tax forms", open: "openTaxForms",
      records: c => arr(c && c.taxForms).filter(f => !f.confirmed),
      fields: r => [["form", "Form", "text"], ["year", "Year", "text"], ["payer", "Payer", "text"], ["recipient", "Recipient", "text"],
        ...arr(r.boxes).map((b, i) => [`box:${i}`, `Box ${str(b.box)}${b.label ? ` (${str(b.label)})` : ""}`, "money"])],
      get: (r, k) => (k.startsWith("box:") ? (arr(r.boxes)[Number(k.slice(4))] || {}).amount : r[k]),
      quote: (r, k) => (k.startsWith("box:") ? (arr(r.boxes)[Number(k.slice(4))] || {}).quote : ""),
      set: (r, k, v) => { if (k.startsWith("box:")) { const b = arr(r.boxes)[Number(k.slice(4))]; if (b) b.amount = v; } else r[k] = v; } },
    { kind: "notice", area: "Notices and decision letters", open: "openNoticeReader",
      records: c => arr(c && c.notices),
      fields: [["from", "From", "text"], ["date", "Notice dated", "date"], ["decision", "What it says", "text"], ["amount", "Amount", "money"], ["deadline", "Deadline printed", "date"], ["answer", "How to answer", "text"]] },
    { kind: "loanstatement", area: "Loan statements", open: "openLoanStatements",
      records: c => arr(c && c.loanStatements),
      fields: [["statementDate", "Statement date", "date"], ["dueDate", "Payment due", "date"], ["amountDue", "Amount due", "money"], ["receivedOn", "Payment received on", "date"], ["paymentReceived", "Payment received", "money"],
        ["toPrincipal", "To principal", "money"], ["toInterest", "To interest", "money"], ["toEscrow", "To escrow", "money"], ["toFees", "To fees", "money"], ["unapplied", "Unapplied (suspense)", "money"],
        ["principal", "Principal balance", "money"], ["escrowBalance", "Escrow balance", "money"], ["lateFee", "Late fee", "money"], ["pastDue", "Past due", "money"]] },
    { kind: "utility", area: "Utility bills", open: "openUtilityBills",
      records: c => arr(c && c.utilityBills),
      fields: [["provider", "Provider", "text"], ["statementDate", "Bill date", "date"], ["periodFrom", "Service from", "date"], ["periodTo", "Service to", "date"], ["usage", "Usage", "number"],
        ["pastDue", "Past due", "money"], ["amountDue", "Amount due", "money"], ["dueDate", "Due date", "date"], ["disconnectOn", "Disconnection date", "date"]] },
    { kind: "order", area: "Court orders", open: "openOrderReader",
      records: c => arr(c && c.orders).filter(o => !o.confirmed),
      fields: r => [["title", "Order", "text"], ["entered", "Entered", "date"], ["judge", "Judge", "text"], ["outcome", "Ruling", "text"],
        ...arr(r.reqs).map((q, i) => [`req:${i}`, `Due: ${orders() ? orders().reqLabel(q) : str(q.what)}`, "date"]),
        ...arr(r.dates).map((d, i) => [`date:${i}`, `${str(d.what) || "Date"} set for`, "date"])],
      get: (r, k) => (k.startsWith("req:") ? (orders() ? orders().due(r, arr(r.reqs)[Number(k.slice(4))]) || null : null)
        : k.startsWith("date:") ? (arr(r.dates)[Number(k.slice(5))] || {}).date : (r.fields || {})[k]),
      quote: (r, k) => (k.startsWith("req:") ? (arr(r.reqs)[Number(k.slice(4))] || {}).quote : k.startsWith("date:") ? (arr(r.dates)[Number(k.slice(5))] || {}).quote : ((r.quotes || {})[k] || {}).quote),
      set: (r, k, v) => {
        if (k.startsWith("req:")) { const q = arr(r.reqs)[Number(k.slice(4))]; if (q) q.due = v || ""; }
        else if (k.startsWith("date:")) { const d = arr(r.dates)[Number(k.slice(5))]; if (d) d.date = v || ""; }
        else { r.fields = r.fields || {}; r.fields[k] = v; }
      },
      // After a ruling keeps the entered date the time limits count from
      after: (c, r, k, v) => {
        if (k !== "entered" && k !== "title") return;
        const ruling = r.rulingId && arr(c.rulings).find(x => x.id === r.rulingId);
        if (ruling) { if (k === "entered") ruling.enteredOn = v || ""; else ruling.title = str(v).slice(0, 300) || ruling.title; }
      } }
  ];
  // Bank and card statements (#1226): only the rows of a statement that doesn't add up to its own closing balance,
  // so the person looks at the few rows that matter, not every transaction
  const need = (name, file) => (typeof self !== "undefined" && self[name]) || (typeof require === "function" ? require(`./${file}`) : null);
  AREAS.push({ kind: "statementrow", area: "Statements that don't add up", open: "openPayments",
    records: c => {
      const P = need("Payments", "payments"), D = need("CaseDocs", "case-documents");
      const lines = arr(c && c.payments && c.payments.lines);
      if (!P || !D || !lines.some(l => l.source === "statement")) return [];
      const off = new Set(P.balanceChecks(D.exhibits(c) || [], [], c).filter(k => !k.ok).map(k => k.exhibit));
      return lines.filter(l => l.source === "statement" && off.has(str(l.cite).split(", Pg")[0]));
    },
    fields: [["date", "Date", "date"], ["description", "Description", "text"], ["amount", "Amount", "money"]],
    get: (r, k) => r[k], set: (r, k, v) => { r[k] = v; } });
  // Areas that keep what they read in r.fields and r.quotes
  for (const a of AREAS) {
    if (a.get) continue;
    a.get = (r, k) => (r.fields || {})[k];
    a.quote = (r, k) => { const q = (r.quotes || {})[k]; return q && typeof q === "object" ? q.quote : q; };
    a.set = (r, k, v) => { r.fields = r.fields || {}; r.fields[k] = v; };
  }
  const byKind = k => AREAS.find(a => a.kind === k) || null;
  const keyOf = (kind, recId, field) => `${kind}:${recId}:${field}`;
  const filled = v => v != null && str(v) !== "";
  const same = v => JSON.stringify(v == null ? null : v);
  function show(type, v) {
    if (!filled(v)) return "";
    if (type === "money") return money(v);
    return str(v);
  }
  const state = c => (c && c.toCheck && typeof c.toCheck === "object" && !Array.isArray(c.toCheck) ? c.toCheck : {});
  function weight(kind, key, type) { if (kind === "order" && (key === "entered" || /^(req|date):/.test(key))) return 2; return DEADLINE.has(key) || DEADLINE.has(`${kind}.${key}`) ? 2 : type === "money" ? 1 : 0; }
  // Two readings of a field agree when they say the same thing: amounts and numbers as numbers, dates as dates,
  // words without case, spacing or punctuation at the ends
  function norm(type, v) {
    if (!filled(v)) return null;
    if (type === "money" || type === "number") { const n = Number(str(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? n : str(v); }
    if (type === "date") return isoDate(v) || str(v);
    return str(v).toLowerCase().replace(/\s+/g, " ").replace(/^[\s.,;:]+|[\s.,;:]+$/g, "");
  }
  // A reading as a flat { key: value }: the lease keeps { key: { value } }, notices, statements and bills keep .fields
  function flat(kind, reading) {
    const r = reading && typeof reading === "object" ? reading : {};
    if (kind === "lease") { const out = {}; for (const [k, v] of Object.entries(r.terms || r)) out[k] = v && typeof v === "object" ? v.value : v; return out; }
    if (r.fields && typeof r.fields === "object" && !Array.isArray(r.fields)) return r.fields;
    return r;
  }
  /** Where two readings both filled a field and say different things: { key: other's value }. The reader saves
   *  this as the record's alt (the reading it didn't keep), so To check puts those fields first */
  function disagree(kind, other, used) {
    const a = byKind(kind), out = {};
    if (!a || typeof a.fields === "function") return out;
    const t = flat(kind, other), u = flat(kind, used);
    for (const [key, , type] of a.fields) {
      const x = norm(type, t[key]), y = norm(type, u[key]);
      if (x != null && y != null && x !== y) out[key] = t[key];
    }
    return out;
  }
  /** Saves (or clears) a record's disagreements; by is the reader whose value is in alt ("text" or "model") */
  function setAlt(record, alt, by = "text") {
    if (!record || typeof record !== "object") return record;
    if (alt && Object.keys(alt).length) { record.alt = { ...alt }; record.altBy = by === "model" ? "model" : "text"; } else { delete record.alt; delete record.altBy; }
    // a new reading's disagreements haven't been asked about yet (#1244)
    if (record.askedAgain) { for (const k of Object.keys(record.alt || {})) delete record.askedAgain[k]; if (!Object.keys(record.askedAgain).length) delete record.askedAgain; }
    return record;
  }

  /** Every field a reader filled in, with whether a person has checked it at its current value */
  function all(caseData) {
    const checks = state(caseData), out = [];
    for (const a of AREAS) {
      for (const r of a.records(caseData)) {
        const fields = typeof a.fields === "function" ? a.fields(r) : a.fields;
        for (const [key, label, type] of fields) {
          const value = a.get(r, key);
          if (!filled(value)) continue;
          const id = keyOf(a.kind, str(r.id), key), c = checks[id];
          const alt = r.alt && filled(r.alt[key]) && norm(type, r.alt[key]) !== norm(type, value) ? r.alt[key] : null;
          out.push({ id, kind: a.kind, area: a.area, open: a.open, recordId: str(r.id), key, label, type, value, shown: show(type, value),
            quote: str(a.quote ? a.quote(r, key) : ""), cite: str(r.cite), exhibitUid: str(r.exhibitUid), readBy: str(r.readBy) || "text",
            askedAgain: str(r.askedAgain && r.askedAgain[key]),
            weight: alt != null ? 3 : weight(a.kind, key, type), alt, altShown: alt != null ? show(type, alt) : "", altBy: alt != null ? (r.altBy === "model" ? "model" : "text") : "", checked: !!(c && same(c.value) === same(value)), check: c || null });
        }
      }
    }
    return out;
  }
  /** What's still to check, deadlines first, then amounts, then the rest; within each, by area and record */
  function pending(caseData) {
    return all(caseData).filter(x => !x.checked).sort((a, b) => b.weight - a.weight || a.area.localeCompare(b.area) || a.recordId.localeCompare(b.recordId, undefined, { numeric: true }));
  }
  function find(caseData, id) {
    const [kind, recordId, ...rest] = str(id).split(":"), key = rest.join(":");
    const a = byKind(kind);
    if (!a) return null;
    const r = a.records(caseData).find(x => str(x.id) === recordId);
    if (!r) return null;
    const fields = typeof a.fields === "function" ? a.fields(r) : a.fields;
    const f = fields.find(x => x[0] === key);
    return f ? { a, r, key, label: f[1], type: f[2] } : null;
  }
  const mark = (caseData, id, how, value, { by = "", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) => {
    if (!caseData.toCheck || typeof caseData.toCheck !== "object" || Array.isArray(caseData.toCheck)) caseData.toCheck = {};
    caseData.toCheck[id] = { how, on: today, by: str(by), value: value == null ? null : value };
  };
  /** The person looked at the page and the field is right */
  function right(caseData, id, opts = {}) {
    const f = find(caseData, id);
    if (!f) return { error: "That field isn't waiting to be checked." };
    const value = f.a.get(f.r, f.key);
    mark(caseData, id, "right", value, opts);
    return { id, value };
  }
  /** The person fixed the field: the area's value changes and it is marked checked at the new value */
  function fix(caseData, id, typed, opts = {}) {
    const f = find(caseData, id);
    if (!f) return { error: "That field isn't waiting to be checked." };
    let v;
    if (f.type === "money") { v = cents(typed); if (v === undefined) return { error: `${f.label} should be an amount, like 1,250.00.` }; }
    else if (f.type === "date") { v = isoDate(typed); if (v === undefined) return { error: `${f.label} should be a date, like 2026-03-01.` }; }
    else if (f.type === "number") { const n = Number(str(typed).replace(/,/g, "")); if (str(typed) && !Number.isFinite(n)) return { error: `${f.label} should be a number.` }; v = str(typed) ? n : null; }
    else v = str(typed).slice(0, 300);
    const was = f.a.get(f.r, f.key);
    f.a.set(f.r, f.key, v);
    if (f.a.after) f.a.after(caseData, f.r, f.key, v);
    mark(caseData, id, "fixed", v, opts);
    if (caseData.toCheck[id]) caseData.toCheck[id].was = was == null ? null : was;
    return { id, value: v, was };
  }
  /** Settles a disagreement after the model was asked again (#1244): winner "kept" leaves the value, "other" puts the
   *  other reader's value in (the record keeps who read it). Either way the field is no longer a disagreement and
   *  is noted as asked again; it still waits in To check for a person */
  function settle(caseData, id, winner) {
    const f = find(caseData, id);
    if (!f) return { error: "That field isn't waiting to be checked." };
    const rec = f.r._ref || f.r;
    const alt = rec.alt && rec.alt[f.key];
    if (!filled(alt)) return { error: `${f.label} has no disagreement to settle.` };
    if (!["kept", "other", "unsure"].includes(winner)) return { error: "Say which reading the page has." };
    // asked, and the answer didn't settle it: it stays a disagreement and isn't asked about again
    if (winner === "unsure") { rec.askedAgain = { ...(rec.askedAgain || {}), [f.key]: "unsure" }; return { id, winner }; }
    const was = f.a.get(f.r, f.key);
    if (winner === "other") { const by = rec.readBy; f.a.set(f.r, f.key, alt); if (by === undefined) delete rec.readBy; else rec.readBy = by; }
    delete rec.alt[f.key];
    if (!Object.keys(rec.alt).length) { delete rec.alt; delete rec.altBy; }
    rec.askedAgain = { ...(rec.askedAgain || {}), [f.key]: winner };
    return { id, winner, value: winner === "other" ? alt : was, was };
  }
  /** Counts for a badge and the agent */
  function counts(caseData) {
    const xs = all(caseData), open = xs.filter(x => !x.checked);
    return { toCheck: open.length, disagree: open.filter(x => x.alt != null).length, deadlines: open.filter(x => x.weight === 2).length, amounts: open.filter(x => x.weight === 1).length, checked: xs.length - open.length };
  }
  /** The words to find on the page for a field: its quote, else the value as printed */
  function needles(item) {
    const out = [];
    if (item.quote) out.push(item.quote);
    if (item.type === "money" && item.value != null) { const d = (Number(item.value) / 100).toFixed(2); out.push(d, Number(d).toLocaleString("en-US", { minimumFractionDigits: 2 })); }
    else if (item.shown) out.push(item.shown);
    if (item.type === "date" && item.value) { const [y, m, d] = str(item.value).split("-"); if (d) out.push(`${Number(m)}/${Number(d)}/${y}`, `${m}/${d}/${y}`); }
    return [...new Set(out.filter(s => str(s).length >= 2))];
  }
  return { AREAS, disagree, setAlt, settle, all, pending, find, right, fix, counts, needles, cents, isoDate, money };
});
