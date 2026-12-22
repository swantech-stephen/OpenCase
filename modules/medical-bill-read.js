// Read medical bills and EOBs (#1189): itemized bills and Explanation of Benefits pages in the exhibits are read into
// lines (date of service, code, description, billed, allowed, insurance paid, patient owes), shown next to the page
// for the person to fix and confirm. A confirmed bill adds its lines to Medical bills, a confirmed EOB is kept with
// the bill for the same provider, and the two are matched line by line. It points out lines billed twice and a
// balance higher than the EOB's patient share; it reads the documents and doesn't say what is owed.
// Pure: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./medical-bills"), require("./damages"));
  else root.MedBillRead = factory(root.MedicalBills, root.Damages);
})(typeof self !== "undefined" ? self : this, function (MedicalBills, Damages) {
  const KINDS = { bill: "Bill", eob: "Explanation of benefits" };
  const FIELDS = ["date", "code", "description", "billed", "allowed", "insPaid", "owes", "remark"];
  // Claim adjustment group codes (CO, PR, OA, PI, CR) with a reason number, and remittance remark codes (N130, MA01, M15)
  const REMARK = /\b(?:(CO|PR|OA|PI|CR)[- ]?(\d{1,3}[A-Z]?)|(MA\d{2,3}|[MN]\d{1,3}))\b/g;
  const DENIED = /\b(denied|denial|not covered|non-?covered|not medically necessary|medical necessity|not authori[sz]ed|prior (authori[sz]ation|approval)|no authori[sz]ation|experimental|investigational|out of network|exclu(ded|sion)|not a covered|timely filing)\b/i;
  const MONEY = ["billed", "allowed", "insPaid", "owes"];
  const str = v => (v == null ? "" : String(v)).trim();
  const cents = v => MedicalBills.cents(v);
  const money = c => MedicalBills.money(c);

  function isoDate(raw) {
    const s = str(raw);
    let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) return s;
    m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
    if (!m) return "";
    const y = m[3].length === 2 ? `20${m[3]}` : m[3], mo = Number(m[1]), d = Number(m[2]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return "";
    return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  /** "eob", "bill" or "" for a page's text */
  function docKind(text) {
    const t = str(text);
    if (!/\d\.\d{2}\b/.test(t)) return "";
    if (/explanation of benefits|this is not a bill|\bEOB\b|claim (number|#)|plan paid|amount (you|patient) (may )?owe/i.test(t)) return "eob";
    if (/(itemized|patient|hospital|medical|clinic|physician)\b[\s\S]{0,200}(statement|bill|charges)|amount due|patient balance|balance due|date of service|CPT|HCPCS|rev(enue)? code/i.test(t)) return "bill";
    return "";
  }

  const AMOUNT = /\(?-?\$?\d{1,3}(?:,\d{3})*\.\d{2}\)?|\(?-?\$?\d+\.\d{2}\)?/g;
  const DATE_AT_START = /^(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/;
  const CODE = /^(?:[A-Z]\d{4}|\d{5}|\d{4}|\d{4}[A-Z]|\d{3,4}-\d{1,2})$/;

  /** Reads a page's text: { kind, provider, account, lines[] } */
  function readText(text) {
    const t = str(text), kind = docKind(t) || "bill";
    const rows = t.split(/\r?\n/).map(s => s.replace(/\s+/g, " ").trim()).filter(Boolean);
    const prov = /(?:provider|from|billing provider|rendering provider)\s*(?:name)?\s*:\s*(.+)/i.exec(t);
    const provider = prov ? prov[1].trim().slice(0, 120) : (rows.find(r => !/\d{2}[/.-]\d{2}|statement|explanation|benefits|page \d|this is not|bill to|patient|account|^(to|re):/i.test(r) && /[a-z]{3}/i.test(r)) || "").slice(0, 120);
    const acct = (kind === "eob" && /claim\s*(?:#|no\.?|number|id)\s*:?\s*([A-Z0-9][A-Z0-9-]{3,})/i.exec(t)) || /account\s*(?:#|no\.?|number)?\s*:?\s*([A-Z0-9][A-Z0-9-]{3,})/i.exec(t);
    const lines = [];
    // the legend of remark codes, printed below the lines on most EOBs: "CO-50: These are non-covered services…"
    const legend = new Map();
    if (kind === "eob") for (const r of rows) {
      const m = /^(?:remark(?: code)?s?:?\s*)?((?:CO|PR|OA|PI|CR)[- ]?\d{1,3}[A-Z]?|MA\d{2,3}|[MN]\d{1,3})\s*[:\-–—]\s*(.{4,})$/i.exec(r);
      if (m && !DATE_AT_START.test(r)) legend.set(remarkKey(m[1]), m[2].trim().slice(0, 200));
    }
    for (const r of rows) {
      const d = DATE_AT_START.exec(r);
      if (!d) continue;
      const date = isoDate(d[1]);
      if (!date) continue;
      let rest = r.slice(d[0].length).trim();
      const codes = kind === "eob" ? [...rest.matchAll(REMARK)].map(m => remarkKey(m[0])) : [];
      if (codes.length) rest = rest.replace(REMARK, " ");
      const deniedWord = kind === "eob" ? (DENIED.exec(rest) || [""])[0] : "";
      const amounts = (rest.match(AMOUNT) || []).map(a => cents(a.replace(/[()]/g, ""))).filter(a => a != null).map(Math.abs);
      if (!amounts.length) continue;
      rest = rest.replace(AMOUNT, " ").replace(/\s+/g, " ").trim();
      const words = rest.split(" ");
      let code = "";
      if (words.length > 1 && CODE.test(words[0])) code = words.shift();
      // a quantity column, unless the number belongs to the description ("level 4", "2 views")
      while (words.length > 2 && /^\d{1,3}$/.test(words[words.length - 1]) && !/^(level|lvl|type|stage|grade|views?|hours?|hrs?|min(utes)?|units?)$/i.test(words[words.length - 2])) words.pop();
      const description = words.join(" ").slice(0, 200);
      if (/^(total|balance|previous|payment received|amount due)/i.test(description)) continue;
      const line = { date, code, description, billed: null, allowed: null, insPaid: null, owes: null, remark: "" };
      if (codes.length || deniedWord) line.remark = codes.map(c => legend.has(c) ? `${c} ${legend.get(c)}` : c).join("; ") || deniedWord;
      if (kind === "eob") {
        line.billed = amounts[0];
        if (amounts.length >= 4) { line.allowed = amounts[1]; line.insPaid = amounts[amounts.length - 2]; line.owes = amounts[amounts.length - 1]; }
        else if (amounts.length === 3) { line.insPaid = amounts[1]; line.owes = amounts[2]; }
        else if (amounts.length === 2) line.owes = amounts[1];
      } else line.billed = amounts[amounts.length - 1];
      lines.push(line);
    }
    return { kind, provider, account: acct ? acct[1] : "", lines };
  }

  const SCHEMA = { type: "json_schema", json_schema: { name: "medical_bill_page", strict: false, schema: { type: "object", properties: {
    kind: { type: "string", enum: ["bill", "eob"], description: "bill: a provider's bill or itemized statement; eob: an insurer's explanation of benefits" },
    provider: { type: "string", description: "The doctor, hospital or clinic that gave the care" },
    account: { type: "string", description: "Account or claim number as printed" },
    lines: { type: "array", items: { type: "object", properties: {
      date: { type: "string", description: "Date of service as printed" },
      code: { type: "string", description: "CPT, HCPCS or revenue code if shown" },
      description: { type: "string" },
      billed: { type: "number", description: "Amount charged, in dollars" },
      allowed: { type: "number", description: "Allowed amount (EOB), in dollars" },
      insPaid: { type: "number", description: "What the plan paid (EOB), in dollars" },
      owes: { type: "number", description: "Patient responsibility (EOB), in dollars" },
      remark: { type: "string", description: "EOB only: the remark or denial code on the line with its meaning from the page's legend, like 'CO-50 Not medically necessary'" } }, required: ["date", "description"] } } },
    required: ["kind", "lines"] } } };

  function messages(text) {
    return [
      { role: "system", content: "You read medical bills and insurance Explanation of Benefits pages. List each service line exactly as printed: date of service, billing code if shown, description, and the amounts shown (billed; and on an EOB the allowed amount, what the plan paid and what the patient may owe). On an EOB, give each line's remark or denial codes with their meaning as printed in the page's legend. Leave out totals, balances forward and payments. Leave a field out if the page doesn't show it. Never make up a line or an amount. Reply with JSON only." },
      { role: "user", content: `Page text:\n\n${str(text).slice(0, 12000)}` }
    ];
  }

  function cleanLine(x, { dollars = false } = {}) {
    if (!x || typeof x !== "object") return null;
    const date = isoDate(x.date);
    const line = { date, code: str(x.code).toUpperCase().slice(0, 12), description: str(x.description).replace(/\s+/g, " ").slice(0, 200) };
    for (const k of MONEY) {
      const v = x[k];
      line[k] = v == null || v === "" ? null : typeof v === "number" ? Math.round(Math.abs(v) * (dollars ? 100 : 1)) : (c => c == null ? null : Math.abs(c))(cents(v));
    }
    line.remark = str(x.remark).replace(/\s+/g, " ").slice(0, 300);
    if (!line.description && !line.code) return null;
    if (line.billed == null && line.owes == null && line.insPaid == null) return null;
    return line;
  }

  function fromModel(reply) {
    const r = reply && typeof reply === "object" ? reply : {};
    const lines = (Array.isArray(r.lines) ? r.lines : []).map(x => cleanLine(x, { dollars: true })).filter(Boolean);
    return { kind: KINDS[r.kind] ? r.kind : "", provider: str(r.provider).slice(0, 120), account: str(r.account).slice(0, 40), lines };
  }

  // Readings waiting to be checked, kept at caseData.medicalBills.readings
  function readings(caseData) { return caseData && caseData.medicalBills && Array.isArray(caseData.medicalBills.readings) ? caseData.medicalBills.readings : []; }
  function rstore(caseData) {
    if (!caseData.medicalBills || typeof caseData.medicalBills !== "object") caseData.medicalBills = {};
    if (!Array.isArray(caseData.medicalBills.bills)) caseData.medicalBills.bills = [];
    if (!Array.isArray(caseData.medicalBills.readings)) caseData.medicalBills.readings = [];
    return caseData.medicalBills.readings;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;
  const findReading = (caseData, id) => readings(caseData).find(r => r.id === id) || null;

  /** Adds (or refreshes) the reading of one exhibit page. A confirmed reading is kept as it is */
  function addReading(caseData, { exhibitUid = "", cite = "", page = 0, kind = "", provider = "", account = "", lines = [], readBy = "text" } = {}) {
    if (!exhibitUid && !cite) return { error: "Which exhibit page is this from?" };
    const list = rstore(caseData);
    const old = list.find(r => r.exhibitUid === exhibitUid && r.page === page && (exhibitUid || r.cite === cite));
    if (old && old.confirmed) return { reading: old, kept: true };
    const reading = { id: old ? old.id : nextId(list, "R"), exhibitUid, cite: str(cite), page: Number(page) || 0, kind: KINDS[kind] ? kind : "bill", provider: str(provider), account: str(account), lines: (lines || []).map(x => cleanLine(x)).filter(Boolean).map(l => ({ ...l })), readBy, confirmed: false };
    if (old) Object.assign(old, reading); else list.push(reading);
    return { reading: old || reading };
  }

  function updateReading(caseData, id, fields = {}) {
    const r = findReading(caseData, id);
    if (!r) return { error: `No reading ${id}.` };
    if (r.confirmed) return { error: "Undo the confirmation before changing it." };
    if (fields.kind !== undefined) { if (!KINDS[fields.kind]) return { error: "kind is bill or eob." }; r.kind = fields.kind; }
    if (fields.provider !== undefined) r.provider = str(fields.provider);
    if (fields.account !== undefined) r.account = str(fields.account);
    if (Array.isArray(fields.lines)) r.lines = fields.lines.map(x => cleanLine(x)).filter(Boolean);
    if (fields.line && Number.isInteger(fields.line.index)) {
      const i = fields.line.index;
      if (fields.line.remove) r.lines.splice(i, 1);
      else {
        const base = i >= r.lines.length ? { date: "", code: "", description: "", billed: null, allowed: null, insPaid: null, owes: null, remark: "" } : r.lines[i];
        const k = fields.line.field, v = fields.line.value;
        if (!FIELDS.includes(k)) return { error: `field is one of ${FIELDS.join(", ")}.` };
        if (k === "date") { const d = isoDate(v); if (str(v) && !d) return { error: "Date should be a date, like 2026-03-01." }; base.date = d; }
        else if (MONEY.includes(k)) base[k] = str(v) === "" ? null : (c => c == null ? null : Math.abs(c))(cents(v));
        else base[k] = k === "code" ? str(v).toUpperCase() : str(v);
        if (i >= r.lines.length) r.lines.push(base);
      }
    }
    return { reading: r };
  }

  function removeReading(caseData, id) {
    const r = findReading(caseData, id);
    if (!r) return false;
    if (r.confirmed) unconfirm(caseData, id);
    caseData.medicalBills.readings = readings(caseData).filter(x => x.id !== id);
    return true;
  }

  const norm = s => str(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\b(inc|llc|pc|pa|the|md)\b/g, "").trim();
  function billFor(caseData, provider) {
    const n = norm(provider);
    return MedicalBills.bills(caseData).find(b => norm(b.provider) === n) || MedicalBills.bills(caseData).find(b => n && (norm(b.provider).includes(n) || n.includes(norm(b.provider)))) || null;
  }

  /** Confirms a reading: a bill's lines go into Medical bills; an EOB is kept with the bill for the same provider */
  function confirm(caseData, id) {
    const r = findReading(caseData, id);
    if (!r) return { error: `No reading ${id}.` };
    if (r.confirmed) return { reading: r, bill: MedicalBills.find(caseData, r.billId) };
    if (!str(r.provider)) return { error: "Who is it from? Type the provider before confirming." };
    if (!r.lines.length) return { error: "No lines to confirm. Add the lines from the page first." };
    if (r.lines.some(l => !l.date)) return { error: "Every line needs its date of service." };
    let bill = billFor(caseData, r.provider);
    if (!bill) {
      const dates = r.lines.map(l => l.date).sort();
      const made = MedicalBills.addBill(caseData, { provider: r.provider, account: r.kind === "bill" ? r.account : "", serviceOn: dates[0] });
      if (made.error) return made;
      bill = made.bill;
    }
    if (r.kind === "bill") {
      bill.lines = Array.isArray(bill.lines) ? bill.lines : [];
      if (!bill.account && r.account) bill.account = r.account;
      r.lines.forEach(l => {
        bill.lines.push({ id: nextId(bill.lines, "L"), date: l.date, code: l.code, description: l.description, qty: 1, amount: l.billed || 0, cite: r.cite, readingId: r.id });
      });
    } else {
      bill.eob = Array.isArray(bill.eob) ? bill.eob : [];
      r.lines.forEach(l => bill.eob.push({ id: nextId(bill.eob, "E"), ...l, cite: r.cite, readingId: r.id, claim: r.account }));
    }
    r.confirmed = true; r.billId = bill.id;
    return { reading: r, bill };
  }

  function unconfirm(caseData, id) {
    const r = findReading(caseData, id);
    if (!r) return { error: `No reading ${id}.` };
    const bill = MedicalBills.find(caseData, r.billId);
    if (bill) {
      bill.lines = (bill.lines || []).filter(l => l.readingId !== r.id);
      if (Array.isArray(bill.eob)) bill.eob = bill.eob.filter(l => l.readingId !== r.id);
    }
    r.confirmed = false; delete r.billId;
    return { reading: r };
  }

  /** Pairs a bill's lines with its EOB lines: same date and the same code, else the same billed amount */
  function match(bill) {
    const lines = Array.isArray(bill && bill.lines) ? bill.lines : [], eob = Array.isArray(bill && bill.eob) ? bill.eob : [];
    const used = new Set(), pairs = [];
    const take = test => { const e = eob.find(x => !used.has(x.id) && test(x)); if (e) used.add(e.id); return e || null; };
    lines.forEach(l => {
      const e = take(x => x.date === l.date && l.code && x.code === l.code) || take(x => x.date === l.date && x.billed != null && x.billed === l.amount);
      pairs.push({ line: l, eob: e });
    });
    const eobOnly = eob.filter(x => !used.has(x.id));
    const share = eob.reduce((s, x) => s + (x.owes || 0), 0);
    return { pairs, eobOnly, share, hasEob: eob.length > 0 };
  }

  /** Things for the person to look at: [{ text, lineId? }] */
  function checks(bill) {
    const out = [];
    if (!bill) return out;
    const m = match(bill);
    const seen = new Map();
    (bill.lines || []).forEach(l => {
      const k = `${l.date}|${l.code || str(l.description).toLowerCase()}|${l.amount}`;
      if (seen.has(k)) out.push({ lineId: l.id, text: `${l.date} ${l.code || l.description} ${money(l.amount)} appears twice on the bill (${seen.get(k)} and ${l.cite || l.id}). Ask whether it was billed twice.` });
      else seen.set(k, l.cite || l.id);
    });
    const eobSeen = new Map();
    (bill.eob || []).forEach(x => {
      const k = `${x.date}|${x.code || str(x.description).toLowerCase()}|${x.billed}`;
      if (eobSeen.has(k) && eobSeen.get(k).claim !== x.claim) out.push({ text: `${x.date} ${x.code || x.description} appears on two explanations of benefits (${eobSeen.get(k).cite} and ${x.cite}). It may have been sent to insurance twice.` });
      else eobSeen.set(k, x);
    });
    if (m.hasEob) {
      const balance = MedicalBills.status(bill).balance;
      if (balance != null && balance > m.share) out.push({ text: `The balance on the bill (${money(balance)}) is more than the patient share on the explanation of benefits (${money(m.share)}). Worth asking the provider about the ${money(balance - m.share)} difference.` });
      m.pairs.forEach(p => {
        if (!p.eob) out.push({ lineId: p.line.id, text: `${p.line.date} ${p.line.code || p.line.description} (${money(p.line.amount)}) has no matching line on the explanation of benefits. Ask whether it was sent to insurance.` });
        else if (p.eob.billed != null && p.eob.billed !== p.line.amount) out.push({ lineId: p.line.id, text: `${p.line.date} ${p.line.code || p.line.description}: the bill says ${money(p.line.amount)}, the explanation of benefits says ${money(p.eob.billed)} was billed.` });
      });
    }
    return out;
  }

  function remarkKey(code) {
    const c = str(code).toUpperCase().replace(/\s+/g, "");
    const m = /^(CO|PR|OA|PI|CR)-?(\d.*)$/.exec(c);
    return m ? `${m[1]}-${m[2]}` : c;
  }

  /** An EOB line the plan didn't pay because of a denial: nothing paid and a denial reason on it */
  function isDenied(x) {
    if (!x || (x.insPaid || 0) > 0) return false;
    const r = str(x.remark);
    if (!r) return false;
    // PR-1, PR-2 and PR-3 are deductible, coinsurance and copay: the plan allowed the line, the patient pays their share
    if (/^PR-[123]\b/.test(r) && !DENIED.test(r)) return false;
    return DENIED.test(r) || /\b(CO|PI|OA)-\d/.test(r) || /^[MN]|^MA/.test(r);
  }

  /** Every denied EOB line across the bills: [{ billId, eobId, provider, claim, date, code, description, billed, remark, cite }] */
  function denials(caseData) {
    const out = [];
    MedicalBills.bills(caseData).forEach(b => (Array.isArray(b.eob) ? b.eob : []).forEach(x => {
      if (isDenied(x)) out.push({ billId: b.id, eobId: x.id, provider: b.provider, claim: str(x.claim), date: x.date, code: x.code, description: x.description, billed: x.billed, remark: x.remark, cite: x.cite });
    }));
    return out;
  }

  /** The fields a health appeal starts with for a denied line (HealthAppeal.set) */
  function appealFields(d) {
    if (!d) return {};
    const what = `${d.description || "the service"}${d.code ? ` (${d.code})` : ""} on ${d.date}`;
    return { request: "claim", provider: str(d.provider), item: what, reason: str(d.remark),
      notes: [d.claim ? `Claim number: ${d.claim}.` : "", d.billed != null ? `Billed ${money(d.billed)}.` : "", d.cite ? `Explanation of benefits: ${d.cite}.` : ""].filter(Boolean).join(" ") };
  }

  /** Adds a bill's lines to Damages with their pages; amount: the EOB's patient share where matched ("owes"), else billed */
  function toDamages(caseData, billId, { use = "owes", category = "Medical expenses" } = {}) {
    const bill = MedicalBills.find(caseData, billId);
    if (!bill) return { error: `No bill ${billId}.` };
    const m = match(bill), existing = Damages.state(caseData).lines, added = [];
    m.pairs.forEach(({ line, eob }) => {
      const amount = use === "owes" && eob && eob.owes != null ? eob.owes : line.amount;
      if (!amount) return;
      const cite = [line.cite, use === "owes" && eob ? eob.cite : ""].filter(Boolean).join("; ");
      const description = `${bill.provider}: ${line.description || line.code}${line.code && line.description ? ` (${line.code})` : ""}`;
      if (existing.some(d => d.date === line.date && d.amount === amount && d.description === description)) return;
      const d = Damages.addLine(caseData, { category, description, amount, date: line.date, cite });
      if (!d.error) added.push(d);
    });
    return { added };
  }

  return { KINDS, FIELDS, isDenied, denials, appealFields, remarkKey, isoDate, docKind, readText, SCHEMA, messages, fromModel, readings, findReading, addReading, updateReading, removeReading, billFor, confirm, unconfirm, match, checks, toDamages };
});
