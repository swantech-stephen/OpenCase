// Medical bills (#794): each bill (provider, dates, amounts, account), its itemized lines with flags for common
// errors, the nonprofit hospital financial assistance window, the No Surprises Act dispute for self-pay patients
// billed well over a good-faith estimate, and letters: asking for an itemized bill, a billing dispute, and a cover
// letter for a financial assistance application. Amounts are in cents. Pure: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MedicalBills = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const FAP_DAYS = 240;        // 26 C.F.R. § 1.501(r)-1(b)(3): application period from the first post-discharge bill
  const ECA_DAYS = 120;        // 26 C.F.R. § 1.501(r)-6: no extraordinary collection actions before 120 days
  const NSA_OVER = 40000;      // 45 C.F.R. § 149.620: $400 or more over the good-faith estimate
  const NSA_DAYS = 120;        // 45 C.F.R. § 149.620: dispute within 120 days of the initial bill
  const RESULTS = { pending: "Waiting", approved: "Approved in full", partial: "Partly approved", denied: "Denied" };

  const str = v => (v == null ? "" : String(v)).trim();
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const todayIso = () => iso(Date.now());
  const addDays = (d, n) => iso(ms(d) + n * 86400000);
  function cents(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number") return Math.round(v * 100);
    const s = String(v).replace(/[$,\s]/g, "");
    const neg = /^\(.*\)$/.test(s) || s.startsWith("-");
    const n = Number(s.replace(/[()-]/g, ""));
    return Number.isFinite(n) ? Math.round(n * 100) * (neg ? -1 : 1) : null;
  }
  const money = c => `${c < 0 ? "-" : ""}$${(Math.abs(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const DATE_FIELDS = ["serviceOn", "dischargeOn", "firstBillOn", "itemizedRequestedOn", "itemizedReceivedOn", "faaAppliedOn", "disputeSentOn"];
  const MONEY_FIELDS = ["charged", "insurancePaid", "adjustments", "patientBalance", "estimate"];
  const TEXT_FIELDS = ["provider", "account", "address", "notes"];
  const FLAG_FIELDS = ["nonprofit", "selfPay", "collections"];

  function bills(caseData) { return caseData && caseData.medicalBills && Array.isArray(caseData.medicalBills.bills) ? caseData.medicalBills.bills : []; }
  function store(caseData) {
    if (!caseData.medicalBills || typeof caseData.medicalBills !== "object") caseData.medicalBills = {};
    if (!Array.isArray(caseData.medicalBills.bills)) caseData.medicalBills.bills = [];
    return caseData.medicalBills.bills;
  }
  const find = (caseData, id) => bills(caseData).find(b => b.id === id) || null;
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;

  function apply(bill, fields) {
    for (const k of DATE_FIELDS) if (fields[k] && !isDate(fields[k])) return `${k} should be YYYY-MM-DD.`;
    if (fields.faaResult && !RESULTS[fields.faaResult]) return `faaResult is one of: ${Object.keys(RESULTS).join(", ")}.`;
    DATE_FIELDS.concat(TEXT_FIELDS).forEach(k => { if (fields[k] !== undefined) bill[k] = str(fields[k]); });
    MONEY_FIELDS.forEach(k => { if (fields[k] !== undefined) bill[k] = cents(fields[k]); });
    FLAG_FIELDS.forEach(k => { if (fields[k] !== undefined) bill[k] = Boolean(fields[k]) && fields[k] !== "false"; });
    if (fields.faaResult !== undefined) bill.faaResult = str(fields.faaResult);
    return null;
  }

  function addBill(caseData, fields = {}) {
    if (!str(fields.provider)) return { error: "Who is the bill from?" };
    const list = store(caseData);
    const bill = { id: nextId(list, "B"), lines: [] };
    const err = apply(bill, fields);
    if (err) return { error: err };
    list.push(bill);
    return { bill };
  }
  function updateBill(caseData, id, fields = {}) {
    const bill = find(caseData, id);
    if (!bill) return { error: `No bill ${id}.` };
    const err = apply(bill, fields);
    return err ? { error: err } : { bill };
  }
  function removeBill(caseData, id) {
    const list = store(caseData), before = list.length;
    caseData.medicalBills.bills = list.filter(b => b.id !== id);
    return caseData.medicalBills.bills.length !== before;
  }

  /** Adds itemized lines from pasted rows: "date  code  description  amount" (tabs, commas or 2+ spaces) */
  function importLines(caseData, id, text) {
    const bill = find(caseData, id);
    if (!bill) return { error: `No bill ${id}.` };
    bill.lines = Array.isArray(bill.lines) ? bill.lines : [];
    let added = 0;
    String(text || "").split(/\r?\n/).forEach(row => {
      const cells = row.split(/\t|,(?=(?:[^"]*"[^"]*")*[^"]*$)| {2,}/).map(s => s.replace(/^"|"$/g, "").trim()).filter(Boolean);
      if (cells.length < 2) return;
      const amount = cents(cells[cells.length - 1]);
      if (amount == null) return;
      let date = "", code = "", rest = cells.slice(0, -1);
      const m = rest[0] && rest[0].match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$|^(\d{4}-\d{2}-\d{2})$/);
      if (m) { date = m[4] || `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; rest = rest.slice(1); }
      if (rest.length > 1 && /^(?=.*\d)[A-Z0-9]{4,7}$/i.test(rest[0])) { code = rest[0].toUpperCase(); rest = rest.slice(1); }
      const qtyMatch = rest.length > 1 && /^\d{1,3}$/.test(rest[rest.length - 1]) ? Number(rest.pop()) : 1;
      bill.lines.push({ id: nextId(bill.lines, "L"), date, code, description: rest.join(" "), qty: qtyMatch, amount });
      added++;
    });
    return { added, lines: bill.lines.length };
  }
  function removeLine(caseData, id, lineId) {
    const bill = find(caseData, id);
    if (!bill) return false;
    const before = (bill.lines || []).length;
    bill.lines = (bill.lines || []).filter(l => l.id !== lineId);
    return bill.lines.length !== before;
  }

  /** Lines worth asking about: { lineId, why } */
  function lineFlags(bill) {
    const out = [], seen = new Map(), lines = Array.isArray(bill.lines) ? bill.lines : [];
    lines.forEach(l => {
      const k = `${l.date}|${l.code || l.description.toLowerCase()}|${l.amount}`;
      if (seen.has(k)) out.push({ lineId: l.id, why: `Same charge, date and amount as line ${seen.get(k)}: possible duplicate.` });
      else seen.set(k, l.id);
      if (l.date && bill.dischargeOn && l.date > bill.dischargeOn) out.push({ lineId: l.id, why: `Dated ${l.date}, after discharge on ${bill.dischargeOn}.` });
      if (l.date && bill.serviceOn && l.date < bill.serviceOn) out.push({ lineId: l.id, why: `Dated ${l.date}, before the date of service ${bill.serviceOn}.` });
      if (!l.code && (str(l.description).length < 5 || /^(misc\w*|supplies|other|general|sundr\w*|pharmacy|services?)$/i.test(str(l.description)))) out.push({ lineId: l.id, why: "No billing code and a vague description: ask what it is." });
    });
    return out;
  }

  /** Totals and the windows for one bill */
  function status(bill, { today = todayIso() } = {}) {
    const lineTotal = (bill.lines || []).reduce((s, l) => s + (l.amount || 0), 0);
    const balance = bill.patientBalance != null ? bill.patientBalance : bill.charged != null ? bill.charged - (bill.insurancePaid || 0) - (bill.adjustments || 0) : lineTotal;
    const r = { balance, lineTotal, flags: lineFlags(bill), faaDue: "", ecaFrom: "", nsa: null };
    if (bill.nonprofit && isDate(bill.firstBillOn)) { r.faaDue = addDays(bill.firstBillOn, FAP_DAYS); r.ecaFrom = addDays(bill.firstBillOn, ECA_DAYS); }
    if (bill.selfPay && bill.estimate != null && bill.charged != null) {
      const over = bill.charged - bill.estimate;
      r.nsa = { over, eligible: over >= NSA_OVER, dueOn: isDate(bill.firstBillOn) ? addDays(bill.firstBillOn, NSA_DAYS) : "", late: isDate(bill.firstBillOn) && addDays(bill.firstBillOn, NSA_DAYS) < today };
    }
    return r;
  }

  function totals(caseData) {
    const list = bills(caseData);
    return { bills: list.length, balance: list.reduce((s, b) => s + status(b).balance, 0), flagged: list.reduce((s, b) => s + lineFlags(b).length, 0) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const out = [];
    bills(caseData).forEach(b => {
      const s = status(b, { today }), name = b.provider;
      if (!b.itemizedRequestedOn) out.push(`${name}: ask for an itemized bill (each charge with its code). Summary bills hide errors.`);
      else if (!b.itemizedReceivedOn && (ms(today) - ms(b.itemizedRequestedOn)) / 86400000 > 30) out.push(`${name}: the itemized bill was asked for on ${b.itemizedRequestedOn} and hasn't come. Ask again in writing and keep a copy.`);
      if (s.flags.length) out.push(`${name}: ${s.flags.length} line${s.flags.length === 1 ? "" : "s"} worth asking about.`);
      if (b.nonprofit && !b.faaAppliedOn) {
        if (!b.firstBillOn) out.push(`${name}: enter the date of the first bill after discharge. A nonprofit hospital's financial assistance application period runs ${FAP_DAYS} days from it.`);
        else if (s.faaDue >= today) out.push(`${name}: you can apply for financial assistance until ${s.faaDue}. Ask for the hospital's financial assistance policy and application.`);
        else out.push(`${name}: the ${FAP_DAYS}-day application period ended ${s.faaDue}. Many hospitals still take applications; ask.`);
      }
      if (b.faaAppliedOn && (!b.faaResult || b.faaResult === "pending") && b.collections) out.push(`${name}: while a complete financial assistance application is pending, a nonprofit hospital is to suspend extraordinary collection actions. Tell the collector it's pending.`);
      if (s.nsa && s.nsa.eligible && !b.disputeSentOn) out.push(s.nsa.late ? `${name}: billed ${money(s.nsa.over)} over the good-faith estimate, but the 120 days to start a dispute ended ${s.nsa.dueOn}.` : `${name}: billed ${money(s.nsa.over)} over the good-faith estimate. A self-pay patient can start a patient-provider dispute${s.nsa.dueOn ? ` by ${s.nsa.dueOn}` : " within 120 days of the first bill"}.`);
      if (b.collections) out.push(`${name}: in collections. Under the credit bureaus' policy, medical collections under $500 and paid ones are not on credit reports, and others wait a year. Debt collection defense can track the collector.`);
    });
    return out;
  }

  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = d => (isDate(d) ? new Date(ms(d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const head = (b, today, subject) => `<p>${esc(fmt(today))}</p>
<p>${esc(b.provider)}<br>${esc(b.address) || "Billing department"}</p>
<p><strong>Re: ${esc(subject)}; account ${esc(b.account || "[account number]")}${b.serviceOn ? `; date of service ${esc(fmt(b.serviceOn))}` : ""}</strong></p>`;
  const sign = me => `<p>Sincerely,<br><br>${esc(me || "[Your name]")}<br>[Address, phone and email]</p>`;

  function itemizedRequestHtml(bill, { me = "", today = todayIso() } = {}) {
    return `${head(bill, today, "Request for an itemized bill")}
<p>Please send me a complete itemized bill for this account: each charge with its date, its billing code (CPT, HCPCS or revenue code), a description, the quantity and the amount, and every payment and adjustment, including what my insurance paid.</p>
<p>Please also send any records of the charges I am being asked to pay. Until I receive the itemized bill and can review it, I dispute the balance and ask that the account not be sent to collections.</p>
${sign(me)}`;
  }

  function disputeHtml(bill, { me = "", today = todayIso() } = {}) {
    const s = status(bill, { today }), lines = bill.lines || [];
    const items = s.flags.map(f => { const l = lines.find(x => x.id === f.lineId) || {}; return `<li>${esc(l.date)} ${esc(l.code)} ${esc(l.description)} ${esc(money(l.amount))}: ${esc(f.why)}</li>`; }).join("");
    const nsa = s.nsa && s.nsa.eligible ? `<p>I was given a good-faith estimate of ${esc(money(bill.estimate))} as a self-pay patient and was billed ${esc(money(bill.charged))}, ${esc(money(s.nsa.over))} more. I am starting the patient-provider dispute process under the No Surprises Act (45 C.F.R. § 149.620) and ask that you not send this bill to collections while it is pending.</p>` : "";
    return `${head(bill, today, "Billing dispute")}
<p>I dispute the following charges on this account:</p>
<ul>${items || "<li>[Charges you dispute and why]</li>"}</ul>
${nsa}
<p>Please correct the bill, send me a corrected itemized statement, and hold the account from collections while you review it. Please answer in writing.</p>
${sign(me)}`;
  }

  function assistanceCoverHtml(bill, { me = "", today = todayIso() } = {}) {
    const s = status(bill, { today });
    return `${head(bill, today, "Financial assistance application")}
<p>Enclosed is my application for financial assistance under your financial assistance policy, with the documents it asks for. The balance on this account is ${esc(money(s.balance))}.</p>
<p>Please review it for this account and any other accounts I have with you, tell me in writing what you decide, and suspend collection while the application is pending. If anything is missing, please tell me what it is.</p>
${sign(me)}`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    bills(caseData).forEach(b => {
      const s = status(b, { today });
      if (s.faaDue && !b.faaAppliedOn && s.faaDue >= today) out.push({ id: `medical-assistance-${b.id}`, type: "filing", kind: "medical-assistance", title: `Financial assistance application: ${b.provider}`, due: s.faaDue, rule: `${FAP_DAYS} days from the first bill after discharge (26 C.F.R. § 1.501(r)-1)`, steps: ["Ask for the financial assistance policy and application.", "Send the application with proof of income; keep a copy."], servedOn: b.firstBillOn, method: "", count: 1, done: false });
      if (s.nsa && s.nsa.eligible && s.nsa.dueOn && !b.disputeSentOn && !s.nsa.late) out.push({ id: `medical-dispute-${b.id}`, type: "filing", kind: "medical-dispute", title: `No Surprises Act dispute: ${b.provider}`, due: s.nsa.dueOn, rule: `${NSA_DAYS} days from the first bill (45 C.F.R. § 149.620)`, steps: ["Start the patient-provider dispute with the good-faith estimate and the bill."], servedOn: b.firstBillOn, method: "", count: 1, done: false });
    });
    return out;
  }

  return { FAP_DAYS, ECA_DAYS, NSA_OVER, NSA_DAYS, RESULTS, cents, money, bills, find, addBill, updateBill, removeBill, importLines, removeLine, lineFlags, status, totals, warnings, itemizedRequestHtml, disputeHtml, assistanceCoverHtml, deadlineEntries };
});
