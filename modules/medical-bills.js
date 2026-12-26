// Medical bills (#794): each bill (provider, dates, amounts, account), its itemized lines with flags for common
// errors, the nonprofit hospital financial assistance window, the No Surprises Act dispute for self-pay patients
// billed well over a good-faith estimate, and letters: asking for an itemized bill, a billing dispute, and a cover
// letter for a financial assistance application. Amounts are in cents. Pure: shared with Node tests.
// Surprise bills (#944): an insured patient's bill for emergency care, from an out-of-network doctor at an in-network
// hospital or surgery center, or from an air ambulance: the No Surprises Act limits it to in-network cost sharing.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MedicalBills = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const FAP_DAYS = 240;        // 26 C.F.R. § 1.501(r)-1(b)(3): application period from the first post-discharge bill
  const ECA_DAYS = 120;        // 26 C.F.R. § 1.501(r)-6: no extraordinary collection actions before 120 days
  const NSA_OVER = 40000;      // 45 C.F.R. § 149.620: $400 or more over the good-faith estimate
  const NSA_DAYS = 120;        // 45 C.F.R. § 149.620: dispute within 120 days of the initial bill
  // 42 U.S.C. §§ 300gg-111, 300gg-131, 300gg-132 and 300gg-135; 45 C.F.R. §§ 149.410, 149.420, 149.440
  const SURPRISE = {
    emergency: "Emergency care (ER or urgent care that treats emergencies, including care after you were stabilized)",
    facility: "Out-of-network doctor or lab at an in-network hospital or surgery center",
    air: "Air ambulance"
  };
  const HELP_DESK = "No Surprises Help Desk: 1-800-985-3059, cms.gov/nosurprises";
  const RESULTS = { pending: "Waiting", approved: "Approved in full", partial: "Partly approved", denied: "Denied" };

  const str = v => (v == null ? "" : String(v)).trim();
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const todayIso = () => { const d = new Date(); return iso(d.getTime() - d.getTimezoneOffset() * 60000); };   // the day where the person is, not UTC's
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
  const MONEY_FIELDS = ["charged", "insurancePaid", "adjustments", "patientBalance", "estimate", "inNetworkShare"];
  const TEXT_FIELDS = ["provider", "account", "address", "notes"];
  const FLAG_FIELDS = ["nonprofit", "selfPay", "collections", "consent", "ancillary"];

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
    if (fields.surprise && !SURPRISE[fields.surprise]) return `surprise is one of: ${Object.keys(SURPRISE).join(", ")}.`;
    if (fields.surprise !== undefined) bill.surprise = str(fields.surprise);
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
    const r = { balance, lineTotal, flags: lineFlags(bill), faaDue: "", ecaFrom: "", nsa: null, surprise: surpriseStatus(bill, balance) };
    if (bill.nonprofit && isDate(bill.firstBillOn)) { r.faaDue = addDays(bill.firstBillOn, FAP_DAYS); r.ecaFrom = addDays(bill.firstBillOn, ECA_DAYS); }
    if (bill.selfPay && bill.estimate != null && bill.charged != null) {
      const over = bill.charged - bill.estimate;
      r.nsa = { over, eligible: over >= NSA_OVER, dueOn: isDate(bill.firstBillOn) ? addDays(bill.firstBillOn, NSA_DAYS) : "", late: isDate(bill.firstBillOn) && addDays(bill.firstBillOn, NSA_DAYS) < today };
    }
    return r;
  }

  /** Whether the No Surprises Act balance-billing protection applies, what's owed and how much over it the bill is.
   *  waivable: a non-emergency, non-ancillary provider at an in-network facility can ask you to give up the protection
   *  with a signed notice and consent form; emergency care, air ambulances and ancillary services (anesthesia,
   *  radiology, pathology, labs, assistant surgeons, hospitalists, intensivists, neonatology) can't. */
  function surpriseStatus(bill, balance) {
    if (!SURPRISE[bill.surprise]) return null;
    if (bill.selfPay) return { kind: bill.surprise, protected: false, reason: "selfPay", owe: null, over: null };
    const waived = bill.surprise === "facility" && !bill.ancillary && Boolean(bill.consent);
    const owe = bill.inNetworkShare != null ? bill.inNetworkShare : null;
    const over = owe != null && balance != null ? Math.max(0, balance - owe) : null;
    return { kind: bill.surprise, protected: !waived, reason: waived ? "consent" : "", owe, over };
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
      const sp = s.surprise;
      if (sp && sp.protected) out.push(`${name}: ${bill_kind(sp.kind)} is covered by the No Surprises Act. You should owe only your in-network cost sharing${sp.owe != null ? ` (${money(sp.owe)}, from your plan's explanation of benefits)` : "; enter it from your plan's explanation of benefits"}${sp.over ? `, so the bill is ${money(sp.over)} too high` : ""}. The provider and your plan settle the rest between themselves. ${HELP_DESK}.`);
      else if (sp && sp.reason === "consent") out.push(`${name}: you signed a notice and consent form, which can give up the protection for a non-emergency doctor who isn't anesthesia, radiology, pathology, a lab, an assistant surgeon, hospitalist or intensivist. It only counts if you got it at least 72 hours before (3 hours for a same-day appointment) with a good-faith estimate, and could refuse. If any of that didn't happen, untick it.`);
      else if (sp && sp.reason === "selfPay") out.push(`${name}: balance-billing protection is for people whose plan covers the care. Without insurance, the good-faith estimate and the $400 dispute are the route.`);
      if (sp && sp.protected && b.collections) out.push(`${name}: a provider can't send a protected surprise bill to collections for more than your in-network cost sharing. Tell the collector, and report it.`);
      if (b.collections) out.push(`${name}: in collections. Under the credit bureaus' policy, medical collections under $500 and paid ones are not on credit reports, and others wait a year. Debt collection defense can track the collector.`);
    });
    return out;
  }

  const bill_kind = k => ({ emergency: "emergency care", facility: "an out-of-network provider at an in-network facility", air: "an air ambulance" }[k] || "this care");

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

  /** Letter to the provider: a protected surprise bill, asking for a corrected bill at in-network cost sharing */
  function surpriseHtml(bill, { me = "", today = todayIso() } = {}) {
    const s = status(bill, { today }), sp = s.surprise || { kind: bill.surprise };
    return `${head(bill, today, "Surprise bill under the No Surprises Act")}
<p>This bill is for ${esc(bill_kind(sp.kind))}, which my health plan covers. Under the No Surprises Act (42 U.S.C. § 300gg-131 and § 300gg-132; 45 C.F.R. § 149.410 and § 149.420), I may be billed only my in-network cost sharing${sp.owe != null ? `, which my plan's explanation of benefits shows as ${esc(money(sp.owe))}` : ""}. Any amount above that is settled between you and my plan.</p>
<p>The bill asks me to pay ${esc(money(s.balance))}${sp.over ? `, ${esc(money(sp.over))} more than I owe` : ""}. Please send a corrected bill showing only my in-network cost sharing, and do not send this account to collections or report it to a credit bureau.</p>
${bill.surprise === "facility" ? "<p>I did not sign a valid notice and consent form giving up these protections.</p>" : ""}
<p>If this isn't corrected within 30 days I will report it to the No Surprises Help Desk and my state insurance department. A copy of my explanation of benefits is enclosed.</p>
${sign(me)}`;
  }

  /** Complaint summary for the No Surprises Help Desk or the state insurance department */
  function surpriseComplaintHtml(bill, { me = "", today = todayIso() } = {}) {
    const s = status(bill, { today }), sp = s.surprise || { kind: bill.surprise };
    const facts = [
      `Provider: ${bill.provider}${bill.account ? `, account ${bill.account}` : ""}${bill.address ? `, ${bill.address}` : ""}.`,
      bill.serviceOn ? `Date of service: ${fmt(bill.serviceOn)}.` : "",
      `Type of care: ${bill_kind(sp.kind)}.`,
      `Amount billed to me: ${money(s.balance)}.`,
      sp.owe != null ? `My in-network cost sharing (from the explanation of benefits): ${money(sp.owe)}.` : "",
      sp.over ? `Amount over what I owe: ${money(sp.over)}.` : "",
      bill.surprise === "facility" ? (bill.consent ? "I signed a notice and consent form; I believe it isn't valid because [why]." : "I did not sign a notice and consent form.") : "",
      bill.disputeSentOn ? `I wrote to the provider on ${fmt(bill.disputeSentOn)}.` : "",
      bill.collections ? "The account was sent to collections." : ""
    ].filter(Boolean);
    return `<p>${esc(fmt(today))}</p>
<p>To: No Surprises Help Desk (1-800-985-3059, cms.gov/nosurprises), and my state department of insurance</p>
<p><strong>Re: Surprise medical bill</strong></p>
<ul>${facts.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
<p>Attached: the bill, my explanation of benefits, and my letter to the provider.</p>
${sign(me)}`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    bills(caseData).forEach(b => {
      const s = status(b, { today });
      if (s.faaDue && !b.faaAppliedOn && s.faaDue >= today) out.push({ id: `medical-assistance-${b.id}`, type: "filing", kind: "medical-assistance", title: `Financial assistance application: ${b.provider}`, due: s.faaDue, rule: `${FAP_DAYS} days from the first bill after discharge (26 C.F.R. § 1.501(r)-1)`, steps: ["Ask for the financial assistance policy and application.", "Send the application with proof of income; keep a copy."], servedOn: b.firstBillOn, method: "", count: 1, done: false });
      if (s.surprise && s.surprise.protected && b.disputeSentOn) out.push({ id: `medical-surprise-${b.id}`, type: "watch", kind: "medical-surprise", title: `Corrected surprise bill from ${b.provider}?`, due: addDays(b.disputeSentOn, 30), rule: "30 days after your letter (a reminder, not a legal deadline)", steps: ["Not corrected? Report it to the No Surprises Help Desk (1-800-985-3059) and your state insurance department."], servedOn: b.disputeSentOn, method: "", count: 1, done: false });
      if (s.nsa && s.nsa.eligible && s.nsa.dueOn && !b.disputeSentOn && !s.nsa.late) out.push({ id: `medical-dispute-${b.id}`, type: "filing", kind: "medical-dispute", title: `No Surprises Act dispute: ${b.provider}`, due: s.nsa.dueOn, rule: `${NSA_DAYS} days from the first bill (45 C.F.R. § 149.620)`, steps: ["Start the patient-provider dispute with the good-faith estimate and the bill."], servedOn: b.firstBillOn, method: "", count: 1, done: false });
    });
    return out;
  }

  return { FAP_DAYS, ECA_DAYS, NSA_OVER, NSA_DAYS, RESULTS, SURPRISE, HELP_DESK, surpriseStatus, surpriseHtml, surpriseComplaintHtml, cents, money, bills, find, addBill, updateBill, removeBill, importLines, removeLine, lineFlags, status, totals, warnings, itemizedRequestHtml, disputeHtml, assistanceCoverHtml, deadlineEntries };
});
