// Debt collector validation notices (#1212): read a collection letter (the federal model form or one like it) into the
// collector, the creditor, the account (last 4 only), the itemization date and its lines (owed then, interest, fees,
// payments since), the total now and the printed "dispute by" date, each with the words on the page. Checks that the
// itemization adds up and names the parts a model-form notice has that this one is missing; then fills Debt collectors.
// Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ValidationNotice = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const str = v => (v == null ? "" : String(v));
  const one = (v, max = 200) => str(v).replace(/\s+/g, " ").trim().slice(0, max);
  const arr = v => (Array.isArray(v) ? v : []);
  const cents = v => { if (v == null || v === "") return null; const n = Number(str(v).replace(/[$,\s]/g, "").replace(/[–—−]/g, "-")); return Number.isFinite(n) ? Math.round(n * 100) : null; };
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
  const AMT = "([-–—−]?\\s*\\$\\s?\\d[\\d,]*(?:\\.\\d{2})?)";
  const last4 = v => { const d = str(v).replace(/[^\d]/g, ""); return d.length >= 4 ? d.slice(-4) : ""; };
  const amt = s => cents(str(s).replace(/\s/g, ""));

  // [field, pattern, how to take the value]
  const FIELDS = [
    ["collector", /^\s*(.{3,80}?)\s+is\s+a\s+debt\s+collector\b/im, m => one(m[1], 120)],
    ["collector", /\b(?:from|debt\s+collector)\s*:\s*(.{3,80})$/im, m => one(m[1], 120)],
    ["creditor", /\b(?:you\s+owe(?:\s+to)?|current\s+creditor|creditor\s+to\s+whom\s+the\s+debt\s+is\s+owed|owed\s+to)\s*:?\s*([A-Z][^\n.]{2,80})/i, m => one(m[1].replace(/\s+(?:an?\s+amount|the\s+amount).*$/i, ""), 120)],
    ["originalCreditor", /\boriginal\s+creditor\s*:?\s*([A-Z][^\n]{2,80})/i, m => one(m[1], 120)],
    ["account", /\b(?:account|acct\.?|reference)\s*(?:number|no\.?|#)?\s*:?\s*([*Xx•.\-\s]*\d[\d*Xx•\-\s]{2,30})/i, m => last4(m[1])],
    ["noticeDate", new RegExp(`^\\s*(?:date|notice\\s+date|letter\\s+date)\\s*:?\\s*${DATE}`, "im"), m => isoDate(m[1])],
    ["itemDate", new RegExp(`\\bas\\s+of\\s+${DATE},?\\s+you\\s+owed\\s*:?\\s*${AMT}?`, "i"), m => isoDate(m[1])],
    ["owedThen", new RegExp(`\\bas\\s+of\\s+${DATE},?\\s+you\\s+owed\\s*:?\\s*${AMT}`, "i"), m => amt(m[2])],
    ["interest", new RegExp(`\\b(?:charged|added)\\s+(?:this\\s+amount\\s+)?in\\s+interest\\s*:?\\s*\\+?\\s*${AMT}`, "i"), m => amt(m[1])],
    ["fees", new RegExp(`\\b(?:charged|added)\\s+(?:this\\s+amount\\s+)?in\\s+fees\\s*:?\\s*\\+?\\s*${AMT}`, "i"), m => amt(m[1])],
    ["paid", new RegExp(`\\b(?:paid|were\\s+credited)\\b[^\\n$]{0,60}?(?:toward|towards)\\s+the\\s+debt\\s*:?\\s*[-–—−]?\\s*${AMT}`, "i"), m => Math.abs(amt(m[1]))],
    ["total", new RegExp(`\\btotal\\s+(?:amount\\s+)?(?:of\\s+the\\s+debt\\s+)?(?:now|due|owed|balance)\\s*:?\\s*${AMT}`, "i"), m => amt(m[1])],
    ["disputeBy", new RegExp(`\\b(?:call\\s+or\\s+write\\s+to\\s+us|dispute\\s+(?:all\\s+or\\s+part\\s+of\\s+)?(?:the|this)\\s+debt|write\\s+to\\s+us)\\b[^\\n]{0,40}?\\bby\\s+${DATE}`, "i"), m => isoDate(m[1])],
    ["disputeBy", new RegExp(`\\bby\\s+${DATE},?\\s+(?:to\\s+)?dispute\\b`, "i"), m => isoDate(m[1])]
  ];

  /** pages [{ text, cite }] → { fields: { name: value }, quotes: { name: { quote, cite } } } */
  function readText(pages) {
    const out = { fields: {}, quotes: {} };
    arr(pages).forEach((p, i) => {
      const text = str(p.text), cite = p.cite || `Pg ${i + 1}`;
      for (const [k, re, take] of FIELDS) {
        if (out.fields[k] != null && out.fields[k] !== "") continue;
        const m = text.match(re); if (!m) continue;
        const v = take(m); if (v == null || v === "" || Number.isNaN(v)) continue;
        out.fields[k] = v;
        const line = text.slice(text.lastIndexOf("\n", m.index) + 1, (text.indexOf("\n", m.index + m[0].length) + 1 || text.length + 1) - 1);
        out.quotes[k] = { quote: one(line.length > 220 ? m[0] : line, 220), cite };
      }
    });
    // A collector's name on its own as the letterhead, when the notice never says "is a debt collector"
    if (!out.fields.collector) {
      const p = arr(pages)[0], first = p && str(p.text).split(/\r?\n/).map(l => l.trim()).find(l => /[A-Za-z]{3}/.test(l) && !/\b(notice|date|re:|dear)\b/i.test(l));
      if (first && /\b(recover\w*|collect\w*|asset|receivable|portfolio|credit\s+(?:management|services)|financial|associates|llc|inc)\b/i.test(first)) { out.fields.collector = one(first, 120); out.quotes.collector = { quote: one(first), cite: p.cite || "Pg 1" }; }
    }
    return out;
  }

  const SCHEMA = { type: "json_schema", json_schema: { name: "validation_notice", strict: true, schema: { type: "object", additionalProperties: false,
    required: ["collector", "creditor", "original_creditor", "account_last4", "notice_date", "itemization_date", "owed_then", "interest", "fees", "paid", "total", "dispute_by", "quotes"],
    properties: { collector: { type: "string" }, creditor: { type: "string" }, original_creditor: { type: "string" }, account_last4: { type: "string" }, notice_date: { type: "string" },
      itemization_date: { type: "string" }, owed_then: { type: "string" }, interest: { type: "string" }, fees: { type: "string" }, paid: { type: "string" }, total: { type: "string" }, dispute_by: { type: "string" },
      quotes: { type: "array", items: { type: "object", additionalProperties: false, required: ["field", "quote", "page"], properties: { field: { type: "string" }, quote: { type: "string" }, page: { type: "integer" } } } } } } } };
  function messages(pages) {
    const text = arr(pages).map((p, i) => `--- Page ${i + 1} ---\n${str(p.text)}`).join("\n").slice(0, 16000);
    return [{ role: "system", content: "You read a debt collection letter (a validation notice). Give the debt collector's name, the creditor the debt is owed to now, the original creditor if named, the last 4 digits of the account only, the letter's date, the itemization date (\"As of <date>, you owed\"), the amount owed then, interest and fees added since, payments or credits since, the total owed now, and the date by which to dispute. Dates as YYYY-MM-DD, amounts as numbers. For each field you fill, give the exact words from the page that show it (field, quote, page). Use empty strings for anything not printed. Reply with JSON only." },
      { role: "user", content: text }];
  }
  const norm = t => str(t).toLowerCase().replace(/[^a-z0-9]/g, "");
  const MAP = { collector: "collector", creditor: "creditor", original_creditor: "originalCreditor", account_last4: "account", notice_date: "noticeDate", itemization_date: "itemDate", owed_then: "owedThen", interest: "interest", fees: "fees", paid: "paid", total: "total", dispute_by: "disputeBy" };
  const MONEY_F = ["owedThen", "interest", "fees", "paid", "total"], DATE_F = ["noticeDate", "itemDate", "disputeBy"];
  /** The model's reading, keeping a field only when its words are on the page (and, for an amount, show it) */
  function fromModel(parsed, pages) {
    const p = parsed && typeof parsed === "object" ? parsed : {}, out = { fields: {}, quotes: {} };
    const quotes = arr(p.quotes);
    for (const [mk, k] of Object.entries(MAP)) {
      let v = p[mk];
      if (MONEY_F.includes(k)) { v = cents(v); if (v != null) v = Math.abs(v); } else if (DATE_F.includes(k)) v = isoDate(v); else if (k === "account") v = last4(v); else v = one(v, 120);
      if (v == null || v === "") continue;
      const q = quotes.find(x => x && (x.field === mk || x.field === k));
      if (!q) continue;
      const n = norm(q.quote); if (n.length < 4) continue;
      const i = [(q.page || 0) - 1, ...arr(pages).map((_, j) => j)].find(j => pages[j] && norm(pages[j].text).includes(n));
      if (i == null) continue;
      if (MONEY_F.includes(k) && !n.includes(String(Math.floor(v / 100)))) continue;
      out.fields[k] = v; out.quotes[k] = { quote: one(q.quote, 220), cite: pages[i].cite || "" };
    }
    return out;
  }
  /** The text reader's fields, with the model's filling in what it missed */
  function merge(text, model) {
    const out = { fields: { ...text.fields }, quotes: { ...text.quotes } };
    for (const k of Object.keys((model && model.fields) || {})) if (out.fields[k] == null || out.fields[k] === "") { out.fields[k] = model.fields[k]; out.quotes[k] = model.quotes[k]; }
    return out;
  }

  /** Does the itemization add up, and which model-form parts are missing: { expected, ok, problems: [], missing: [] } */
  function check(r) {
    const f = (r && r.fields) || {}, problems = [], missing = [];
    let expected = null;
    if (f.owedThen != null) {
      expected = f.owedThen + (f.interest || 0) + (f.fees || 0) - (f.paid || 0);
      if (f.total != null && Math.abs(expected - f.total) > 1) problems.push(`The itemization comes to ${money(expected)} (${money(f.owedThen)} owed${f.interest ? ` + ${money(f.interest)} interest` : ""}${f.fees ? ` + ${money(f.fees)} fees` : ""}${f.paid ? ` − ${money(f.paid)} paid` : ""}), but the total printed is ${money(f.total)}, a difference of ${money(f.total - expected)}.`);
    }
    const NEED = [["collector", "the debt collector's name"], ["creditor", "the creditor the debt is owed to now"], ["itemDate", "the itemization date (\"As of …, you owed\")"], ["owedThen", "the amount owed on the itemization date"], ["total", "the total owed now"], ["disputeBy", "a date to dispute by"]];
    for (const [k, label] of NEED) if (f[k] == null || f[k] === "") missing.push(label);
    if (f.owedThen != null && f.interest == null && f.fees == null && f.paid == null) missing.push("the interest, fees and payments since the itemization date (even if they're $0)");
    if (f.disputeBy && f.noticeDate) {
      const days = Math.round((Date.parse(`${f.disputeBy}T12:00:00Z`) - Date.parse(`${f.noticeDate}T12:00:00Z`)) / 86400000);
      if (days < 35) problems.push(`The dispute date is ${days} days after the letter's date; collectors usually allow at least 30 days after you receive it, plus time for mail (often 35 or more after the letter's date).`);
    }
    return { expected, ok: !problems.length && !missing.length, problems, missing };
  }
  /** Fields for Debt collectors: { name, account, amount, creditor, noticeReceivedOn, disputeByPrinted } */
  function toCollector(r, { receivedOn = "" } = {}) {
    const f = (r && r.fields) || {};
    return { name: f.collector || "", account: f.account || "", amount: f.total != null ? f.total : f.owedThen != null ? f.owedThen : undefined,
      creditor: f.originalCreditor || f.creditor || "", noticeReceivedOn: receivedOn || "", disputeByPrinted: f.disputeBy || "" };
  }
  /** Adds the notice to Debt collectors (the same collector by name, else a new one); keeps the notice's words */
  function apply(caseData, r, DebtCollectors, { exhibitUid = "", cite = "", receivedOn = "", readBy = "text", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const c = toCollector(r, { receivedOn });
    if (!c.name) return { error: "The collector's name wasn't found; type it in first." };
    const f = Object.fromEntries(Object.entries(c).filter(([k, v]) => v !== undefined && v !== "" && k !== "name"));
    const have = DebtCollectors.read(caseData).collectors.find(x => norm(x.name) === norm(c.name));
    const out = have ? DebtCollectors.updateCollector(caseData, have.id, f) : DebtCollectors.addCollector(caseData, { name: c.name, ...f });
    if (out.error) return out;
    out.collector.notice = { exhibitUid, cite, readBy, readOn: today, fields: { ...r.fields }, quotes: { ...r.quotes } };
    return { collector: out.collector, added: !have };
  }
  const looksLike = text => /\bdebt\s+collector\b/i.test(str(text)) && /\b(you\s+owed|itemization|dispute)\b/i.test(str(text));
  const LABELS = { collector: "Debt collector", creditor: "Creditor now", originalCreditor: "Original creditor", account: "Account (last 4)", noticeDate: "Letter dated", itemDate: "Itemization date", owedThen: "Owed then", interest: "Interest since", fees: "Fees since", paid: "Paid or credited since", total: "Total now", disputeBy: "Dispute by" };
  const show = (k, v) => (v == null || v === "" ? "" : MONEY_F.includes(k) ? money(v) : k === "account" ? `ending ${v}` : str(v));

  return { readText, SCHEMA, messages, fromModel, merge, check, toCollector, apply, looksLike, LABELS, show, money, isoDate, MONEY_F };
});
