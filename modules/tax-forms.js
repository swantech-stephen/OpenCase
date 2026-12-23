// Tax forms received (#1200): W-2, 1099 (NEC, MISC, INT, DIV, G, K, R), 1098, 1098-E and 1098-T read from an
// exhibit's text into their boxes, each with the page's words and page, to check and confirm. They're listed in the
// tax-time packet with a total per form and box. ID numbers are kept as their last 4 digits only, in the fields and
// in every quote. Records only: nothing here says what's taxable or where a number goes on a return.
//
//   caseData.taxForms = [{ id: "TF1", form: "W-2", year: "2025", payer, payerId4, recipient, recipientId4,
//     boxes: [{ box: "1", label, amount (cents), quote, cite }], exhibitUid, cite, readBy, confirmed, confirmedOn, readOn }]
// Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TaxForms = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const str = v => (v == null ? "" : String(v));
  const one = (v, max = 200) => str(v).replace(/\s+/g, " ").trim().slice(0, max);
  const arr = v => (Array.isArray(v) ? v : []);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const cents = v => { const m = str(v).replace(/[,$\s]/g, "").match(/^\(?(-?\d+(?:\.\d{1,2})?)\)?$/); return m ? Math.round(Number(m[1]) * 100) * (/^\(/.test(str(v).trim()) ? -1 : 1) : 0; };
  const money = c => `${c < 0 ? "-" : ""}$${(Math.abs(Math.round(Number(c) || 0)) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const NOTE = "These are the forms as received, for your records and your preparer. They don't say what's taxable or where a number goes on a return.";

  // The boxes kept per form: [box, label, the words that name it on the form]
  const FORMS = {
    "W-2": { name: "Wage and Tax Statement", from: "Employer", boxes: [
      ["1", "Wages, tips, other compensation", /wages,?\s*tips,?\s*(and\s+)?other\s+comp/i], ["2", "Federal income tax withheld", /federal\s+income\s+tax\s+withheld/i],
      ["3", "Social security wages", /social\s+security\s+wages/i], ["4", "Social security tax withheld", /social\s+security\s+tax\s+withheld/i],
      ["5", "Medicare wages and tips", /medicare\s+wages(\s+and\s+tips)?/i], ["6", "Medicare tax withheld", /medicare\s+tax\s+withheld/i],
      ["16", "State wages, tips, etc.", /state\s+wages,?\s*tips/i], ["17", "State income tax", /state\s+income\s+tax(?!\s+refund)/i]] },
    "1099-NEC": { name: "Nonemployee Compensation", from: "Payer", boxes: [["1", "Nonemployee compensation", /nonemployee\s+compensation/i], ["4", "Federal income tax withheld", /federal\s+income\s+tax\s+withheld/i]] },
    "1099-MISC": { name: "Miscellaneous Information", from: "Payer", boxes: [["1", "Rents", /\brents\b/i], ["2", "Royalties", /\broyalties\b/i], ["3", "Other income", /\bother\s+income\b/i],
      ["4", "Federal income tax withheld", /federal\s+income\s+tax\s+withheld/i], ["6", "Medical and health care payments", /medical\s+and\s+health\s+care\s+payments/i], ["9", "Crop insurance proceeds", /crop\s+insurance\s+proceeds/i]] },
    "1099-INT": { name: "Interest Income", from: "Payer", boxes: [["1", "Interest income", /\binterest\s+income\b/i], ["2", "Early withdrawal penalty", /early\s+withdrawal\s+penalty/i],
      ["3", "Interest on U.S. Savings Bonds and Treasury obligations", /interest\s+on\s+u\.?\s*s\.?\s+savings\s+bonds/i], ["4", "Federal income tax withheld", /federal\s+income\s+tax\s+withheld/i]] },
    "1099-DIV": { name: "Dividends and Distributions", from: "Payer", boxes: [["1a", "Total ordinary dividends", /total\s+ordinary\s+dividends/i], ["1b", "Qualified dividends", /qualified\s+dividends/i],
      ["2a", "Total capital gain distributions", /total\s+capital\s+gain\s+distr/i], ["4", "Federal income tax withheld", /federal\s+income\s+tax\s+withheld/i]] },
    "1099-G": { name: "Certain Government Payments", from: "Payer", boxes: [["1", "Unemployment compensation", /unemployment\s+compensation/i], ["2", "State or local income tax refunds, credits, or offsets", /state\s+or\s+local\s+income\s+tax\s+refunds/i],
      ["4", "Federal income tax withheld", /federal\s+income\s+tax\s+withheld/i], ["7", "Agriculture payments", /agricultur(e|al)\s+payments/i]] },
    "1099-K": { name: "Payment Card and Third Party Network Transactions", from: "Filer", boxes: [["1a", "Gross amount of payment card/third party network transactions", /gross\s+amount\s+of\s+payment\s+card/i], ["4", "Federal income tax withheld", /federal\s+income\s+tax\s+withheld/i]] },
    "1099-R": { name: "Distributions From Pensions, Annuities, Retirement or Profit-Sharing Plans, IRAs, Insurance Contracts, etc.", from: "Payer", boxes: [["1", "Gross distribution", /gross\s+distribution/i], ["2a", "Taxable amount", /taxable\s+amount(?!\s+not)/i], ["4", "Federal income tax withheld", /federal\s+income\s+tax\s+withheld/i]] },
    "1098": { name: "Mortgage Interest Statement", from: "Lender", boxes: [["1", "Mortgage interest received from payer(s)/borrower(s)", /mortgage\s+interest\s+received/i], ["2", "Outstanding mortgage principal", /outstanding\s+mortgage\s+principal/i],
      ["5", "Mortgage insurance premiums", /mortgage\s+insurance\s+premiums/i], ["10", "Other (such as property taxes)", /real\s+estate\s+tax(es)?|property\s+tax(es)?/i]] },
    "1098-E": { name: "Student Loan Interest Statement", from: "Lender", boxes: [["1", "Student loan interest received by lender", /student\s+loan\s+interest\s+received/i]] },
    "1098-T": { name: "Tuition Statement", from: "School", boxes: [["1", "Payments received for qualified tuition and related expenses", /payments\s+received\s+for\s+qualified\s+tuition/i], ["5", "Scholarships or grants", /scholarships\s+or\s+grants/i]] }
  };
  const FORM_NAMES = Object.keys(FORMS);

  // ---- ID numbers: only ever the last 4 ----
  const SSN = /\b(\d{3})[- ]?(\d{2})[- ]?(\d{4})\b/g, EIN = /\b(\d{2})-(\d{3})(\d{4})\b/g, MASKED = /(?:\*|x|X|#){3,}[- *xX#]*(\d{4})\b/;
  /** Text with every SSN or EIN shown as its last 4 digits */
  const redact = t => str(t).replace(EIN, (m, a, b, c) => `**-***${c}`).replace(SSN, (m, a, b, c) => `***-**-${c}`);
  const last4 = t => { const s = str(t), m = s.match(/\b\d{2}-\d{3}(\d{4})\b/) || s.match(/\b\d{3}[- ]?\d{2}[- ]?(\d{4})\b/) || s.match(MASKED); return m ? m[1] : ""; };

  // ---- Which form ----
  const FORM_RE = [["1099-NEC", /1099-?\s*NEC\b|nonemployee\s+compensation/i], ["1099-MISC", /1099-?\s*MISC\b/i], ["1099-INT", /1099-?\s*INT\b/i], ["1099-DIV", /1099-?\s*DIV\b/i],
    ["1099-G", /1099-?\s*G\b|certain\s+government\s+payments/i], ["1099-K", /1099-?\s*K\b|third\s+party\s+network\s+transactions/i], ["1099-R", /1099-?\s*R\b|distributions\s+from\s+pensions/i],
    ["1098-E", /1098-?\s*E\b|student\s+loan\s+interest\s+statement/i], ["1098-T", /1098-?\s*T\b|tuition\s+statement/i], ["1098", /\bform\s+1098\b|mortgage\s+interest\s+statement/i],
    ["W-2", /\bW-?\s*2\b|wage\s+and\s+tax\s+statement/i]];
  const detect = text => { const t = str(text); for (const [f, re] of FORM_RE) if (re.test(t)) return f; return ""; };
  const yearOf = text => { const t = str(text); const m = t.match(/\b(?:tax\s+year|calendar\s+year|for\s+(?:the\s+)?year)\s*:?\s*(20\d{2})\b/i) || t.match(/\b(20\d{2})\s+(?:form\s+)?(?:W-?2|1099|1098)\b/i) || t.match(/\b(?:W-?2|1099-?[A-Z]*|1098-?[A-Z]?)\s+(?:form\s+)?(20\d{2})\b/i) || t.match(/\b(20\d{2})\b/); return m ? m[1] : ""; };

  const lines = pages => arr(pages).flatMap((p, pi) => str(p.text).split(/\r?\n/).map((l, li) => ({ text: l, page: pi, line: li, cite: p.cite || "" })));
  const AMOUNT = /\$?\s?\(?-?\d{1,3}(?:,\d{3})*(?:\.\d{2})|\$?\s?\(?-?\d+\.\d{2}\)?/;
  // The rest of a label's own words ("address, and ZIP code", "and initial Last name"), not a name
  const LABEL_WORDS = /^(and\b|or\b|address|street|city|zip|initial|last\s+name|first\s+name|tin\b|federal|identification|no\.?\b|number|telephone|phone)|\b(zip\s+code|city\s+or\s+town|street\s+address|foreign\s+postal)\b/i;
  /** The name printed after a label (same line after a colon, or the next line) */
  function nameAfter(ls, re) {
    for (let i = 0; i < ls.length; i++) {
      const m = ls[i].text.match(re); if (!m) continue;
      const rest = one(ls[i].text.slice(m.index + m[0].length).replace(/^[\s:,.-]+/, ""));
      const own = rest && !LABEL_WORDS.test(rest), v = own ? rest : one((ls[i + 1] || {}).text);
      if (v && !/^\d|^(address|street|city)\b/i.test(v) && !LABEL_WORDS.test(v)) return { value: v.slice(0, 120), quote: one(redact(own ? ls[i].text : `${ls[i].text} ${(ls[i + 1] || {}).text}`), 240), cite: ls[i].cite };
    }
    return null;
  }

  /** Reads one form from its pages: { form, year, payer, recipient, payerId4, recipientId4, boxes, quotes } */
  function readText(pages) {
    const all = arr(pages).map(p => str(p.text)).join("\n");
    const form = detect(all), def = FORMS[form];
    const ls = lines(pages);
    const out = { form, year: yearOf(all), payer: "", recipient: "", payerId4: "", recipientId4: "", boxes: [], quotes: {} };
    if (!def) return out;
    const payer = nameAfter(ls, /\b(employer'?s?|payer'?s?|filer'?s?|recipient\/lender'?s?|lender'?s?|filer'?s)\s+name\b[^:\n]*?:?|\b(employer|payer|lender|filer)\s*:/i);
    if (payer) { out.payer = payer.value; out.quotes.payer = payer; }
    const recip = nameAfter(ls, /\b(employee'?s?|recipient'?s?|payer'?s?\/borrower'?s?|borrower'?s?|student'?s?)\s+(first\s+)?name\b[^:\n]*?:?|\b(employee|recipient|borrower|student)\s*:/i);
    if (recip) { out.recipient = recip.value; out.quotes.recipient = recip; }
    // The number after the label: a line can hold both the payer's and the recipient's
    const idLine = re => { for (const x of ls) { const m = x.text.match(re); if (m) { const d = last4(x.text.slice(m.index)); if (d) return d; } } return ""; };
    out.payerId4 = idLine(/\b(employer|payer|filer|lender)('?s)?\s+(federal\s+)?(identification\s+number|ein|tin)\b|\bemployer\s+identification\b/i);
    out.recipientId4 = idLine(/\b(employee|recipient|borrower|student)('?s)?\s+(social\s+security\s+number|ssn|tin|taxpayer\s+identification)\b/i);
    for (const [box, label, re] of def.boxes) {
      for (let i = 0; i < ls.length; i++) {
        const m = ls[i].text.match(re); if (!m) continue;
        const after = ls[i].text.slice(m.index + m[0].length);
        let a = after.match(AMOUNT), quoteText = ls[i].text;
        if (!a && ls[i + 1] && !def.boxes.some(([, , r]) => r.test(ls[i + 1].text))) { a = ls[i + 1].text.match(AMOUNT); quoteText = `${ls[i].text} ${ls[i + 1].text}`; }
        if (!a) continue;
        const amount = cents(a[0]);
        if (!amount) break;
        out.boxes.push({ box, label, amount, quote: one(redact(quoteText), 240), cite: ls[i].cite });
        break;
      }
    }
    return out;
  }

  // ---- The AI model's reading ----
  const SCHEMA = { type: "json_schema", json_schema: { name: "tax_form", strict: true, schema: { type: "object", additionalProperties: false, required: ["form", "year", "payer", "recipient", "boxes"], properties: {
    form: { type: "string", enum: [...FORM_NAMES, "other"] }, year: { type: "string" },
    payer: { type: "object", additionalProperties: false, required: ["name", "quote", "page"], properties: { name: { type: "string" }, quote: { type: "string" }, page: { type: "integer" } } },
    recipient: { type: "object", additionalProperties: false, required: ["name", "quote", "page"], properties: { name: { type: "string" }, quote: { type: "string" }, page: { type: "integer" } } },
    boxes: { type: "array", items: { type: "object", additionalProperties: false, required: ["box", "amount", "quote", "page"], properties: { box: { type: "string" }, amount: { type: "string" }, quote: { type: "string" }, page: { type: "integer" } } } } } } } };
  function messages(pages) {
    const text = arr(pages).map((p, i) => `--- Page ${i + 1} ---\n${redact(p.text)}`).join("\n").slice(0, 16000);
    return [{ role: "system", content: `You read one US tax information form (W-2, 1099, 1098) from its text. Say which form it is (${FORM_NAMES.join(", ")} or "other") and the tax year. Give the payer's (employer, payer, lender, school) name and the recipient's name. For each box that has an amount, give the box number as printed (like "1", "2a", "1b"), the amount, the exact words from the page that show it (copy them; keep them short), and the page number. Leave out boxes that are blank. Never copy a full Social Security number or EIN. Reply with JSON only.` },
      { role: "user", content: text }];
  }
  const norm = t => str(t).toLowerCase().replace(/[^a-z0-9.]/g, "");
  const pageOf = (pages, quote, page) => { const q = norm(quote); if (q.length < 4) return -1; const i = (page || 0) - 1; if (pages[i] && norm(redact(pages[i].text)).includes(q)) return i; return pages.findIndex(p => norm(redact(p.text)).includes(q)); };
  /** The model's reading, keeping only what its quote shows on the page */
  function fromModel(parsed, pages) {
    const p = parsed && typeof parsed === "object" ? parsed : {};
    const form = FORMS[p.form] ? p.form : "", def = FORMS[form];
    const out = { form, year: /^20\d{2}$/.test(str(p.year)) ? str(p.year) : "", payer: "", recipient: "", payerId4: "", recipientId4: "", boxes: [], quotes: {} };
    for (const k of ["payer", "recipient"]) {
      const x = p[k] || {}, i = pageOf(pages, x.quote, x.page);
      if (i >= 0 && one(x.name)) { out[k] = one(x.name, 120); out.quotes[k] = { value: out[k], quote: one(redact(x.quote), 240), cite: pages[i].cite || "" }; }
    }
    for (const b of arr(p.boxes)) {
      const box = one(str(b.box).replace(/^\s*box\s*/i, ""), 4).toLowerCase(), i = pageOf(pages, b.quote, b.page), amount = cents(b.amount);
      if (i < 0 || !amount || !norm(b.quote).includes(norm(String(Math.abs(amount) / 100).split(".")[0]))) continue;
      const known = def && def.boxes.find(x => x[0] === box);
      if (out.boxes.some(x => x.box === box)) continue;
      out.boxes.push({ box, label: known ? known[1] : `Box ${box}`, amount, quote: one(redact(b.quote), 240), cite: pages[i].cite || "" });
    }
    return out;
  }

  // ---- Kept in the case ----
  const list = caseData => (caseData && Array.isArray(caseData.taxForms) ? caseData.taxForms : []);
  const get = (caseData, id) => list(caseData).find(f => f.id === id) || null;
  const nextId = c => `TF${list(c).reduce((n, f) => Math.max(n, Number(str(f.id).replace(/\D/g, "")) || 0), 0) + 1}`;
  const keyOf = f => `${f.form}|${f.year}|${norm(f.payer)}`;
  /** The forms that look like the same one received twice: { id: [other ids] } */
  function duplicates(caseData) {
    const by = new Map(), out = {};
    for (const f of list(caseData)) { if (!f.form || !f.year || !f.payer) continue; const k = keyOf(f); by.set(k, [...(by.get(k) || []), f.id]); }
    for (const ids of by.values()) if (ids.length > 1) ids.forEach(id => { out[id] = ids.filter(x => x !== id); });
    return out;
  }
  /** Adds a reading as a form to check. An exhibit already read is read again in place, unless it was confirmed */
  function add(caseData, reading, { exhibitUid = "", cite = "", readBy = "text", today = todayIso() } = {}) {
    if (!caseData) return { error: "No case open." };
    const r = reading || {};
    if (!FORMS[r.form]) return { error: "That doesn't look like a W-2, 1099 or 1098. Check the page, or choose the form and type the boxes." };
    if (!Array.isArray(caseData.taxForms)) caseData.taxForms = [];
    const was = exhibitUid ? caseData.taxForms.find(f => f.exhibitUid === exhibitUid) : null;
    if (was && was.confirmed) return { form: was, kept: true };
    const f = was || { id: nextId(caseData) };
    Object.assign(f, { form: r.form, year: r.year || "", payer: one(r.payer, 120), recipient: one(r.recipient, 120), payerId4: str(r.payerId4).slice(-4), recipientId4: str(r.recipientId4).slice(-4),
      boxes: arr(r.boxes).map(b => ({ box: str(b.box), label: one(b.label, 120), amount: Number(b.amount) || 0, quote: one(redact(b.quote), 240), cite: one(b.cite, 80) })),
      quotes: { payer: r.quotes && r.quotes.payer ? { quote: redact(r.quotes.payer.quote), cite: r.quotes.payer.cite } : null, recipient: r.quotes && r.quotes.recipient ? { quote: redact(r.quotes.recipient.quote), cite: r.quotes.recipient.cite } : null },
      exhibitUid, cite, readBy, confirmed: false, confirmedOn: "", readOn: today });
    if (!was) caseData.taxForms.push(f);
    const dup = duplicates(caseData)[f.id];
    return { form: f, ...(dup ? { duplicateOf: dup } : {}) };
  }
  const EDITABLE = ["form", "year", "payer", "recipient", "payerId4", "recipientId4"];
  function setField(caseData, id, key, value) {
    const f = get(caseData, id);
    if (!f) return { error: `No form ${id}.` };
    if (f.confirmed) return { error: "Undo the confirmation to change it." };
    if (!EDITABLE.includes(key)) return { error: `Can't set ${key}.` };
    if (key === "form" && !FORMS[value]) return { error: "Choose a W-2, 1099 or 1098 form." };
    if (key === "year" && value && !/^(19|20)\d{2}$/.test(str(value).trim())) return { error: "Give the year, like 2025." };
    f[key] = /Id4$/.test(key) ? str(value).replace(/\D/g, "").slice(-4) : key === "form" ? value : one(value, 120);
    return { form: f };
  }
  /** Sets a box's amount; index -1 adds a box; { remove: true } removes it */
  function setBox(caseData, id, index, patch = {}) {
    const f = get(caseData, id);
    if (!f) return { error: `No form ${id}.` };
    if (f.confirmed) return { error: "Undo the confirmation to change it." };
    if (index === -1) {
      const box = one(str(patch.box).replace(/^\s*box\s*/i, ""), 4).toLowerCase();
      if (!box) return { error: "Give the box number, like 1 or 2a." };
      if (f.boxes.some(b => b.box === box)) return { error: `Box ${box} is already listed.` };
      const known = FORMS[f.form] && FORMS[f.form].boxes.find(x => x[0] === box);
      f.boxes.push({ box, label: known ? known[1] : one(patch.label, 120) || `Box ${box}`, amount: cents(patch.amount), quote: "", cite: "" });
      return { form: f };
    }
    const b = f.boxes[index];
    if (!b) return { error: "No such box." };
    if (patch.remove) { f.boxes.splice(index, 1); return { form: f }; }
    if ("amount" in patch) b.amount = cents(patch.amount);
    return { form: f };
  }
  function confirm(caseData, id, { today = todayIso() } = {}) {
    const f = get(caseData, id);
    if (!f) return { error: `No form ${id}.` };
    if (!f.year) return { error: "Give the tax year first." };
    if (!f.boxes.length) return { error: "No boxes with amounts yet. Add them from the form." };
    f.confirmed = true; f.confirmedOn = today;
    return { form: f };
  }
  function unconfirm(caseData, id) { const f = get(caseData, id); if (!f) return { error: `No form ${id}.` }; f.confirmed = false; f.confirmedOn = ""; return { form: f }; }
  function remove(caseData, id) { const i = list(caseData).findIndex(f => f.id === id); if (i < 0) return { error: `No form ${id}.` }; caseData.taxForms.splice(i, 1); return { removed: id }; }

  /** A year's forms for the tax packet: { rows, byForm: [{ form, count, boxes: [{ box, label, total }] }], unconfirmed, duplicates, csv } */
  function forYear(caseData, year) {
    const y = str(year), rows = list(caseData).filter(f => f.year === y);
    const by = new Map();
    for (const f of rows.filter(f => f.confirmed)) {
      const o = by.get(f.form) || { form: f.form, count: 0, boxes: new Map() };
      o.count++;
      for (const b of f.boxes) { const x = o.boxes.get(b.box) || { box: b.box, label: b.label, total: 0 }; x.total += b.amount; o.boxes.set(b.box, x); }
      by.set(f.form, o);
    }
    const order = f => FORM_NAMES.indexOf(f);
    const byForm = [...by.values()].sort((a, b) => order(a.form) - order(b.form)).map(o => ({ form: o.form, count: o.count, boxes: [...o.boxes.values()].sort((a, b) => a.box.localeCompare(b.box, "en", { numeric: true })) }));
    const dups = duplicates(caseData), dupRows = rows.filter(f => dups[f.id]);
    const cell = v => { const s = String(v == null ? "" : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const csvRows = rows.filter(f => f.confirmed).flatMap(f => f.boxes.map(b => [f.form, f.year, f.payer, f.payerId4 ? `ends ${f.payerId4}` : "", f.recipient, b.box, b.label, (b.amount / 100).toFixed(2), f.cite]));
    return { rows, byForm, unconfirmed: rows.filter(f => !f.confirmed).length, duplicates: dupRows.length ? [...new Set(dupRows.map(f => `${f.form} from ${f.payer}`))] : [],
      csv: csvRows.length ? [["Form", "Year", "From", "Their ID", "To", "Box", "Box name", "Amount", "Page"], ...csvRows].map(r => r.map(cell).join(",")).join("\n") + "\n" : "" };
  }
  const years = caseData => [...new Set(list(caseData).map(f => f.year).filter(Boolean))];
  const summaryLine = f => `${f.form} ${f.year} from ${f.payer || "?"}: ${f.boxes.map(b => `box ${b.box} ${money(b.amount)}`).join(", ") || "no boxes"}${f.confirmed ? "" : " (not confirmed)"}`;

  return { FORMS, FORM_NAMES, NOTE, redact, last4, detect, yearOf, readText, SCHEMA, messages, fromModel, list, get, duplicates, add, setField, setBox, confirm, unconfirm, remove, forYear, years, summaryLine, money, cents };
});
