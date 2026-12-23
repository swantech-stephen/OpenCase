// Utility bills (#1214): read a power, gas, water, phone or internet bill into the provider, the account (last 4), the
// service period, the meter readings and whether they were actual or estimated, the usage, each charge, the past
// due, the amount and date due and any disconnection date, each with the words on the page. Across bills: usage by
// month, a jump against the average or the same month a year before, estimated readings in a row, and charges that
// show up without having been on earlier bills. These are things to check, not findings. Pure logic: shared with
// Node tests.
//   caseData.utilityBills = [{ id: UB1, exhibitUid, cite, readBy, fields, quotes, charges: [{ label, amount, quote }] }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.UtilityBills = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const str = v => (v == null ? "" : String(v));
  const one = (v, max = 200) => str(v).replace(/\s+/g, " ").trim().slice(0, max);
  const arr = v => (Array.isArray(v) ? v : []);
  const norm = v => str(v).toLowerCase().replace(/[^a-z0-9$]+/g, " ").trim();
  const cents = v => { if (v == null || v === "") return null; const n = Number(str(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(Math.abs(n) * 100) : null; };
  const num = v => { const n = Number(str(v).replace(/[,\s]/g, "")); return Number.isFinite(n) ? n : null; };
  const money = c => (c == null ? "" : `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function isoDate(v) {
    const s = one(v);
    let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/); if (m) return m[0];
    m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/); if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    m = s.match(/\b([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/); if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    return "";
  }
  const DATE = "(\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}|\\d{4}-\\d{2}-\\d{2}|[A-Za-z]{3,9}\\.?\\s+\\d{1,2},?\\s+\\d{4})";
  const AMT = "\\$\\s?(\\d[\\d,]*\\.\\d{2})";
  const UNITS = "kwh|therms?|ccf|hcf|gallons?|gal|cubic\\s+feet|cf|gb|minutes?";
  const SERVICE = [["electric", /\b(kwh|electric(?:ity)?|power)\b/i], ["gas", /\b(therms?|natural\s+gas|gas\s+service)\b/i], ["water", /\b(water|sewer|gallons?|ccf|hcf)\b/i], ["internet", /\b(internet|broadband|wi-?fi|data\s+usage)\b/i], ["phone", /\b(wireless|cell(?:ular)?|mobile|phone\s+line|talk\s*&?\s*text)\b/i]];
  const SERVICE_LABEL = { electric: "Electric", gas: "Gas", water: "Water", internet: "Internet", phone: "Phone" };

  const lineAt = (text, m) => text.slice(text.lastIndexOf("\n", m.index) + 1, (text.indexOf("\n", m.index + m[0].length) + 1 || text.length + 1) - 1);
  const FIELDS = [
    ["statementDate", new RegExp(`\\b(?:bill(?:ing)?\\s+date|statement\\s+date|date\\s+of\\s+bill)\\s*:?\\s*${DATE}`, "i"), m => isoDate(m[1])],
    ["periodFrom", new RegExp(`\\b(?:service\\s+(?:period|from|dates?)|billing\\s+period)\\s*:?\\s*(?:from\\s+)?${DATE}\\s*(?:-|–|to|through|thru)\\s*${DATE}`, "i"), m => isoDate(m[1])],
    ["periodTo", new RegExp(`\\b(?:service\\s+(?:period|from|dates?)|billing\\s+period)\\s*:?\\s*(?:from\\s+)?${DATE}\\s*(?:-|–|to|through|thru)\\s*${DATE}`, "i"), m => isoDate(m[2])],
    ["readingPrev", /\b(?:previous|prior|last)\s+(?:meter\s+)?reading\s*:?\s*([\d,]+)/i, m => num(m[1])],
    ["readingCur", /\b(?:current|present|this)\s+(?:meter\s+)?reading\s*:?\s*([\d,]+)/i, m => num(m[1])],
    ["readingType", /\b(estimated|actual)\s+(?:meter\s+)?reading\b|\breading\s+(?:type\s*:?\s*)?\(?(estimated|actual|E|A)\)?(?=\s|$)/im, m => (/^e/i.test(m[1] || m[2]) ? "estimated" : "actual")],
    ["usage", new RegExp(`\\b(?:usage|total\\s+usage|you\\s+used|consumption|kwh\\s+used|data\\s+used)\\b[^\\n\\d]{0,25}([\\d,]+(?:\\.\\d+)?)\\s*(${UNITS})\\b`, "i"), m => num(m[1])],
    ["unit", new RegExp(`\\b(?:usage|total\\s+usage|you\\s+used|consumption|kwh\\s+used|data\\s+used)\\b[^\\n\\d]{0,25}[\\d,]+(?:\\.\\d+)?\\s*(${UNITS})\\b`, "i"), m => m[1].toLowerCase().replace(/^therm$/, "therms").replace(/^gal(lon)?$/, "gallons").replace(/^kwh$/, "kWh").replace(/^gb$/, "GB").replace(/^(ccf|hcf)$/, s => s.toUpperCase())],
    ["pastDue", new RegExp(`\\b(?:past\\s+due(?:\\s+amount|\\s+balance)?|previous\\s+balance\\s+(?:unpaid|due)|amount\\s+past\\s+due|overdue\\s+amount)\\b[^\\n$]{0,25}${AMT}`, "i"), m => cents(m[1])],
    ["amountDue", new RegExp(`\\b(?:total\\s+amount\\s+due|amount\\s+due|total\\s+due|please\\s+pay)\\b[^\\n$]{0,25}${AMT}`, "i"), m => cents(m[1])],
    ["dueDate", new RegExp(`\\b(?:due\\s+date|payment\\s+due(?:\\s+by|\\s+date)?|due\\s+by|pay\\s+by)\\s*:?\\s*${DATE}`, "i"), m => isoDate(m[1])],
    ["disconnectOn", new RegExp(`\\b(?:disconnect(?:ed|ion)?|shut\\s*off|shutoff|terminat(?:ed|ion)\\s+of\\s+service|service\\s+(?:will\\s+be\\s+|may\\s+be\\s+)?(?:disconnected|interrupted|terminated))\\b[^\\n]{0,60}?(?:on\\s+or\\s+after|after|on|by|as\\s+early\\s+as|date\\s*:)\\s*${DATE}`, "i"), m => isoDate(m[1])]
  ];
  const NOT_CHARGE = /\b(total|amount\s+due|past\s+due|previous\s+balance|balance|payment|paid|thank\s+you|credit\s+balance|due\s+date|pay\s+by|deposit\s+held)\b/i;

  /** pages [{ text, cite }] → { fields, quotes, charges } */
  function readText(pages) {
    const out = { fields: {}, quotes: {}, charges: [] };
    arr(pages).forEach((p, i) => {
      const text = str(p.text), cite = p.cite || `Pg ${i + 1}`;
      for (const [k, re, take] of FIELDS) {
        if (out.fields[k] != null && out.fields[k] !== "") continue;
        const m = text.match(re); if (!m) continue;
        const v = take(m); if (v == null || v === "") continue;
        out.fields[k] = v; out.quotes[k] = { quote: one(lineAt(text, m), 200), cite };
      }
      if (!out.fields.account) { const m = text.match(/\baccount\s*(?:number|no\.?|#)?\s*:?\s*([*Xx•\-\s]*\d[\d*Xx•\-\s]{3,24})/i); if (m) { const d = m[1].replace(/\D/g, ""); if (d.length >= 4) { out.fields.account = d.slice(-4); out.quotes.account = { quote: one(lineAt(text, m), 200), cite }; } } }
      for (const line of text.split("\n")) {
        const m = line.match(/^\s*([A-Za-z][A-Za-z0-9 &/().,'’-]{2,60}?)\s*(?:\.{2,}|:|\s{2,}|\t)\s*\$?\s?(\d[\d,]*\.\d{2})\s*$/);
        if (!m || NOT_CHARGE.test(m[1])) continue;
        const label = one(m[1].replace(/[.:\s]+$/, ""), 60);
        if (!out.charges.some(c => norm(c.label) === norm(label))) out.charges.push({ label, amount: cents(m[2]), quote: one(line, 200), cite });
      }
    });
    if (out.fields.readingType == null && /\(E\)|\bestimated\b/i.test(arr(pages).map(p => str(p.text)).join("\n"))) {
      const p = arr(pages).find(x => /\(E\)|\bestimated\b/i.test(str(x.text))), m = str(p.text).match(/[^\n]*(?:\(E\)|\bestimated\b)[^\n]*/i);
      out.fields.readingType = "estimated"; out.quotes.readingType = { quote: one(m[0], 200), cite: p.cite || "" };
    }
    if (out.fields.usage == null && out.fields.readingPrev != null && out.fields.readingCur != null && out.fields.readingCur >= out.fields.readingPrev) out.fields.usage = out.fields.readingCur - out.fields.readingPrev;
    const all = arr(pages).map(p => str(p.text)).join("\n");
    const svc = SERVICE.find(([, re]) => re.test(all)); if (svc) out.fields.service = svc[0];
    const first = arr(pages)[0] && str(arr(pages)[0].text).split("\n").map(l => l.trim()).find(l => l.length > 2 && !/^(account|bill|statement|service|date)\b/i.test(l) && !new RegExp(DATE).test(l));
    if (first) { out.fields.provider = one(first, 80); out.quotes.provider = { quote: one(first, 200), cite: arr(pages)[0].cite || "Pg 1" }; }
    return out;
  }

  const LABELS = { provider: "Provider", service: "Service", account: "Account (last 4)", statementDate: "Bill date", periodFrom: "Service from", periodTo: "Service to",
    readingPrev: "Previous reading", readingCur: "Current reading", readingType: "Reading", usage: "Usage", pastDue: "Past due", amountDue: "Amount due", dueDate: "Due date", disconnectOn: "Disconnection date" };
  const MONEY_F = ["pastDue", "amountDue"], DATE_F = ["statementDate", "periodFrom", "periodTo", "dueDate", "disconnectOn"];
  const show = (k, v, f = {}) => (MONEY_F.includes(k) ? money(v) : k === "usage" ? `${Number(v).toLocaleString("en-US")}${f.unit ? ` ${f.unit}` : ""}` : k === "service" ? SERVICE_LABEL[v] || str(v) : str(v));
  const monthOf = b => str(b.fields.periodTo || b.fields.statementDate || b.fields.dueDate).slice(0, 7);

  const SCHEMA = { type: "json_schema", json_schema: { name: "utility_bill", schema: { type: "object", properties: {
    ...Object.fromEntries(["provider", "account", "statementDate", "periodFrom", "periodTo", "readingPrev", "readingCur", "readingType", "usage", "unit", "pastDue", "amountDue", "dueDate", "disconnectOn"].map(k => [k, { type: "string" }])),
    quotes: { type: "array", items: { type: "object", properties: { field: { type: "string" }, quote: { type: "string" }, page: { type: "number" } }, required: ["field", "quote"] } } },
    required: ["quotes"] } } };
  function messages(pages) {
    const body = arr(pages).map((p, i) => `[Page ${i + 1}]\n${str(p.text).slice(0, 6000)}`).join("\n\n").slice(0, 16000);
    return [{ role: "system", content: "Read this utility, phone or internet bill. Fill only what is printed: provider, account (last 4 digits), statementDate, periodFrom, periodTo, readingPrev, readingCur, readingType (actual or estimated), usage, unit, pastDue, amountDue, dueDate, disconnectOn (a disconnection or shutoff date). Dates as YYYY-MM-DD. For each field you fill add a quote: the exact words from the page and the page number. Reply with JSON only." },
      { role: "user", content: body }];
  }
  function fromModel(p, pages) {
    const out = { fields: {}, quotes: {} };
    if (!p || typeof p !== "object") return out;
    const quotes = arr(p.quotes);
    for (const k of Object.keys(SCHEMA.json_schema.schema.properties)) {
      if (k === "quotes") continue;
      let v = p[k];
      if (MONEY_F.includes(k)) v = cents(v); else if (DATE_F.includes(k)) v = isoDate(v); else if (["readingPrev", "readingCur", "usage"].includes(k)) v = num(v);
      else if (k === "readingType") v = /^e/i.test(str(v)) ? "estimated" : /^a/i.test(str(v)) ? "actual" : ""; else if (k === "account") { const d = str(v).replace(/\D/g, ""); v = d.length >= 4 ? d.slice(-4) : ""; } else v = one(v, 80);
      if (v == null || v === "") continue;
      if (k === "unit") { out.fields.unit = v; continue; }
      const q = quotes.find(x => x && x.field === k); if (!q) continue;
      const n = norm(q.quote); if (n.length < 4) continue;
      const i = [(q.page || 0) - 1, ...arr(pages).map((_, j) => j)].find(j => pages[j] && norm(pages[j].text).includes(n));
      if (i == null) continue;
      if (MONEY_F.includes(k) && !n.replace(/\s/g, "").includes(String(Math.floor(v / 100)))) continue;
      out.fields[k] = v; out.quotes[k] = { quote: one(q.quote, 200), cite: pages[i].cite || "" };
    }
    return out;
  }
  function merge(text, model) {
    const out = { fields: { ...text.fields }, quotes: { ...text.quotes }, charges: arr(text.charges) };
    for (const k of Object.keys((model && model.fields) || {})) if (out.fields[k] == null || out.fields[k] === "") { out.fields[k] = model.fields[k]; if (model.quotes[k]) out.quotes[k] = model.quotes[k]; }
    return out;
  }

  const list = caseData => (caseData && Array.isArray(caseData.utilityBills) ? caseData.utilityBills : []);
  function add(caseData, r, { exhibitUid = "", cite = "", readBy = "text" } = {}) {
    if (!caseData.utilityBills) caseData.utilityBills = [];
    const have = caseData.utilityBills.find(b => exhibitUid && b.exhibitUid === exhibitUid);
    const b = have || { id: `UB${caseData.utilityBills.reduce((m, x) => Math.max(m, Number(str(x.id).slice(2)) || 0), 0) + 1}` };
    Object.assign(b, { exhibitUid, cite, readBy, fields: { ...r.fields }, quotes: { ...r.quotes }, charges: arr(r.charges).map(c => ({ ...c })) });
    if (!have) caseData.utilityBills.push(b);
    return { bill: b, added: !have };
  }
  function remove(caseData, id) { const i = list(caseData).findIndex(b => b.id === id); if (i < 0) return { error: `No bill ${id}.` }; return { bill: caseData.utilityBills.splice(i, 1)[0] }; }

  /** Accounts: bills grouped by provider + account (or service), each in month order */
  function accounts(bills) {
    const map = new Map();
    for (const b of arr(bills)) { const key = `${norm(b.fields.provider)}|${b.fields.account || b.fields.service || ""}`; if (!map.has(key)) map.set(key, []); map.get(key).push(b); }
    return [...map.values()].map(bs => bs.slice().sort((a, b) => monthOf(a).localeCompare(monthOf(b))));
  }

  /** For one account's bills in month order: { months: [{ month, usage, unit, estimated, amountDue }], points: [{ billId, month, what }] } */
  function analyze(bills) {
    const bs = arr(bills).slice().sort((a, b) => monthOf(a).localeCompare(monthOf(b))), points = [];
    const months = bs.map(b => ({ id: b.id, month: monthOf(b), usage: b.fields.usage, unit: b.fields.unit || "", estimated: b.fields.readingType === "estimated", amountDue: b.fields.amountDue, cite: b.cite }));
    months.forEach((m, i) => {
      if (m.usage == null) return;
      const others = months.slice(0, i).filter(x => x.usage != null);
      const yearAgo = months.find(x => x.usage != null && x.month && m.month && Number(x.month.slice(0, 4)) === Number(m.month.slice(0, 4)) - 1 && x.month.slice(5) === m.month.slice(5));
      if (yearAgo && yearAgo.usage > 0 && m.usage >= yearAgo.usage * 1.5) points.push({ billId: m.id, month: m.month, kind: "jump", what: `Usage in ${m.month} (${m.usage.toLocaleString("en-US")} ${m.unit}) is ${Math.round((m.usage / yearAgo.usage - 1) * 100)}% more than the same month a year before (${yearAgo.usage.toLocaleString("en-US")}).` });
      else if (others.length >= 2) {
        const avg = others.reduce((t, x) => t + x.usage, 0) / others.length;
        if (avg > 0 && m.usage >= avg * 1.5) points.push({ billId: m.id, month: m.month, kind: "jump", what: `Usage in ${m.month} (${m.usage.toLocaleString("en-US")} ${m.unit}) is ${Math.round((m.usage / avg - 1) * 100)}% more than the average of the ${others.length} months before it (${Math.round(avg).toLocaleString("en-US")}).` });
      }
    });
    let run = [];
    months.forEach((m, i) => { if (m.estimated) run.push(m); if (!m.estimated || i === months.length - 1) { if (run.length >= 2) points.push({ billId: run[run.length - 1].id, month: run[run.length - 1].month, kind: "estimated", what: `The meter was estimated ${run.length} months in a row (${run.map(x => x.month).join(", ")}); ask for an actual reading and a corrected bill.` }); run = []; } });
    bs.forEach((b, i) => {
      if (i === 0) return;
      const seen = new Set(bs.slice(0, i).flatMap(x => arr(x.charges).map(c => norm(c.label))));
      for (const c of arr(b.charges)) if (!seen.has(norm(c.label))) points.push({ billId: b.id, month: monthOf(b), kind: "charge", what: `“${c.label}” (${money(c.amount)}) is on the ${monthOf(b)} bill but not on earlier ones; ask what it is for.` });
    });
    return { months, points };
  }

  /** Disconnection dates still ahead, for the calendar (skips one Utility shutoff already has) */
  function deadlineEntries(caseData, { today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const shut = caseData && caseData.utilityShutoff && caseData.utilityShutoff.shutoffOn;
    return list(caseData).filter(b => b.fields.disconnectOn && b.fields.disconnectOn >= today && b.fields.disconnectOn !== shut).map(b => ({
      id: `ub-${b.id}`, type: "filing", kind: "utility", title: `Disconnection date on the ${b.fields.provider || "utility"} bill${b.fields.account ? ` (account ending ${b.fields.account})` : ""}`,
      due: b.fields.disconnectOn, rule: `Printed on the bill: “${(b.quotes.disconnectOn || {}).quote || ""}” (${(b.quotes.disconnectOn || {}).cite || b.cite}). Call the utility before then about a payment plan, a medical certificate or assistance.`,
      steps: [], servedOn: b.fields.statementDate || "", method: "", count: 1, done: false }));
  }
  /** Fields for Utility shutoff from a bill with a disconnection date */
  const toShutoff = b => ({ utility: b.fields.provider || "", service: ["electric", "gas", "water"].includes(b.fields.service) ? b.fields.service : "other", account: b.fields.account ? `ending ${b.fields.account}` : "", pastDue: b.fields.pastDue != null ? b.fields.pastDue : undefined, noticeOn: b.fields.statementDate || "", shutoffOn: b.fields.disconnectOn || "" });
  /** Fields for a phone, internet or cable bill dispute's addBill */
  const toTelecom = b => ({ month: monthOf(b), billed: b.fields.amountDue != null ? b.fields.amountDue / 100 : 0, statementOn: b.fields.statementDate || "" });

  const looksLike = text => /\b(account|service)\b/i.test(str(text)) && /\b(amount\s+due|total\s+due|due\s+date)\b/i.test(str(text)) && /\b(kwh|therms?|ccf|gallons|meter|usage|internet|wireless|water|electric|gas)\b/i.test(str(text));

  return { readText, LABELS, MONEY_F, DATE_F, SERVICE_LABEL, show, monthOf, SCHEMA, messages, fromModel, merge, list, add, remove, accounts, analyze, deadlineEntries, toShutoff, toTelecom, looksLike, money, isoDate };
});
