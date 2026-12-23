// Property tax notice reader (#1202): an assessment notice exhibit read into the parcel, owner, address, tax year, the
// land, building and total values with last year's, the assessed value, the exemptions listed, the notice date and an
// appeal deadline printed on it, each with the page's words and page. Confirming fills Property tax appeal
// (property-tax.js); a printed deadline goes on the calendar, and when none is printed the county's period stays the
// user's entry. Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PropertyTaxNotice = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const str = v => (v == null ? "" : String(v));
  const one = (v, max = 200) => str(v).replace(/\s+/g, " ").trim().slice(0, max);
  const arr = v => (Array.isArray(v) ? v : []);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  /** "05/30/2026", "April 15, 2026", "2026-05-30" → "2026-05-30" */
  function isoDate(v) {
    const s = one(v);
    let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/); if (m) return m[0];
    m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/); if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    m = s.match(/\b([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/); if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    return "";
  }
  const DATE = /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4}\b/;
  const AMOUNT = /\$?\s*\d{1,3}(?:,\d{3})+(?:\.\d{2})?|\$\s*\d+(?:\.\d{2})?|\b\d{4,}(?:\.\d{2})?\b/g;
  const cents = v => { const n = Number(str(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null; };
  const money = c => (c == null ? "" : `$${Math.round(c / 100).toLocaleString("en-US")}`);

  // [field, label words]; the value is what follows the label on the line
  const LABELS = [
    ["parcel", /\b(?:parcel\s*(?:id|number|no\.?|#)?|map\s*\/?\s*parcel|account\s*(?:number|no\.?|#)|property\s+id|pin)\s*[:#]?\s*/i],
    ["owner", /\b(?:owner(?:'s)?\s*(?:name)?|taxpayer(?:\s+name)?)\s*:\s*/i],
    ["address", /\b(?:property\s+(?:address|location)|situs(?:\s+address)?|location\s+address)\s*:?\s*/i],
    ["taxYear", /\b(?:tax|appraisal|assessment|valuation)\s+year\s*:?\s*/i],
    ["noticeOn", /\b(?:notice\s+date|date\s+of\s+(?:this\s+)?notice|date\s+mailed|mail(?:ing)?\s+date)\s*:?\s*/i],
    ["appealBy", /\b(?:last\s+(?:day|date)\s+to\s+(?:file\s+(?:a\s+|an\s+)?(?:written\s+)?)?(?:appeal|protest)|(?:appeal|protest)\s+deadline|deadline\s+to\s+(?:file\s+(?:an?\s+)?)?(?:appeal|protest)|(?:appeal|protest)s?\s+must\s+be\s+(?:filed|received|postmarked)\s+(?:by|no\s+later\s+than|on\s+or\s+before)|file\s+(?:an?\s+)?(?:appeal|protest)\s+by)\s*:?\s*/i]
  ];
  const VALUE_ROWS = [
    ["land", /^\s*(?:land(?:\s+(?:market\s+)?value)?)\b/i],
    ["building", /^\s*(?:improvements?|buildings?|structures?|dwelling)(?:\s+(?:market\s+)?value)?\b/i],
    ["total", /^\s*(?:total(?:\s+(?:fair\s+)?market)?(?:\s+value)?|(?:fair\s+)?market\s+value|appraised\s+value|total\s+appraised(?:\s+value)?)\b/i],
    ["assessed", /^\s*(?:(?:total\s+)?assessed\s+value|taxable\s+value|net\s+taxable(?:\s+value)?)\b/i]
  ];
  const EXEMPT = [["homestead", /homestead|\bHS\b|\bH\d\b/i], ["senior", /senior|over\s*65|\bOV\s*65\b|elderly|\bage\b/i], ["veteran", /veteran|\bDV\d?\b|\bDVHS\b/i], ["disability", /disab|\bDP\b/i]];

  /** Reads the notice's text: pages [{ text, cite }] → { fields, values, exemptions, county, quotes } */
  function readText(pages) {
    const lines = [];
    arr(pages).forEach((p, pi) => str(p.text).split(/\r?\n/).forEach(t => { if (t.trim()) lines.push({ t: t.trim(), cite: p.cite || `Pg ${pi + 1}` }); }));
    const out = { fields: {}, values: {}, exemptions: [], exemptionsListed: [], quotes: {} };
    const put = (k, v, l) => { if (v && !out.fields[k]) { out.fields[k] = v; out.quotes[k] = { quote: one(l.t, 200), cite: l.cite }; } };
    // Which column is last year's in a two-column table: the header names "prior/previous/last year" before or after "current"
    let priorFirst = null;
    for (const l of lines) {
      const h = l.t.toLowerCase(), p = h.search(/prior|previous|last\s+year/), c = h.search(/current|this\s+year|proposed|new\s+value/);
      if (p >= 0 && c >= 0) { priorFirst = p < c; break; }
      const yrs = [...h.matchAll(/\b(20\d{2})\b/g)].map(m => Number(m[1]));
      if (yrs.length === 2 && yrs[0] !== yrs[1] && /value|land|total/i.test(h)) { priorFirst = yrs[0] < yrs[1]; break; }
    }
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i], t = l.t;
      for (const [k, re] of LABELS) {
        const m = t.match(re); if (!m) continue;
        const rest = t.slice(m.index + m[0].length).trim() || (lines[i + 1] ? lines[i + 1].t : "");
        if (k === "noticeOn" || k === "appealBy") { const d = rest.match(DATE); if (d) put(k, isoDate(d[0]), l); }
        else if (k === "taxYear") { const y = rest.match(/^\D{0,3}(20\d{2})\b/); if (y) put(k, y[1], l); }
        else if (k === "parcel") { const v = rest.match(/^[A-Z0-9][A-Z0-9 .\-\/]{2,30}?(?=\s{2,}|\s+[A-Z][a-z]+\s*:|$)/i); if (v && /\d/.test(v[0])) put(k, one(v[0], 40), l); }
        else put(k, one(rest.split(/\s{2,}|\s+(?:[A-Z][a-z]+\s){0,2}[A-Z][a-z]+\s*:/)[0], 120), l);
      }
      if (!out.fields.appealBy && /\b(?:appeal|protest)\b/i.test(t) && /\b(?:by|before|no\s+later\s+than|deadline)\b/i.test(t)) { const d = t.match(DATE); if (d) put("appealBy", isoDate(d[0]), l); }
      if (!out.fields.taxYear) { const y = t.match(/^\s*(20\d{2})\s+(?:annual\s+)?(?:notice\s+of\s+)?(?:assessment|appraised\s+value|property\s+value)/i); if (y) put("taxYear", y[1], l); }
      if (!out.county) { const c = t.match(/\b([A-Z][A-Za-z]+(?:\s[A-Z][A-Za-z]+)?)\s+County\b/); if (c && !/^(The|Your|This)$/.test(c[1])) { out.county = c[1]; out.quotes.county = { quote: one(t, 200), cite: l.cite }; } }
      // Values: a row label then one or two amounts; "(2025: $75,000)" or "Prior year: $X" names last year's
      for (const [k, re] of VALUE_ROWS) {
        if (out.values[k] || !re.test(t)) continue;
        if (k === "total" && /\bland\b|improvement/i.test(t) && !/^\s*total/i.test(t)) continue;
        const nums = (t.match(AMOUNT) || []).filter(x => !/^\s*20\d{2}\s*$/.test(x)).map(cents).filter(x => x != null);
        const prior = t.match(/(?:\(\s*(?:20\d{2}|prior(?:\s+year)?|last\s+year)\s*:?\s*|prior\s+year\s*:?\s*|last\s+year\s*:?\s*)(\$?\s*[\d,]+(?:\.\d{2})?)/i);
        let current = null, last = null;
        if (prior) { last = cents(prior[1]); current = nums.find(n => n !== last) ?? null; }
        else if (nums.length >= 2) [last, current] = priorFirst === false ? [nums[1], nums[0]] : [nums[0], nums[1]];
        else if (nums.length === 1) current = nums[0];
        if (current == null) continue;
        out.values[k] = { current, prior: last, quote: one(t, 200), cite: l.cite };
      }
      if (/exemption/i.test(t)) {
        const listed = t.replace(/^.*?exemptions?\s*(?:claimed|granted|applied)?\s*:?\s*/i, "").trim();
        if (listed && !/^(none|n\/a|-)$/i.test(listed)) {
          out.exemptionsListed.push(one(listed, 120));
          for (const [k, re] of EXEMPT) if (re.test(t) && !out.exemptions.some(x => x.key === k)) out.exemptions.push({ key: k, quote: one(t, 200), cite: l.cite });
        }
      }
    }
    if (!out.values.total && out.values.land && out.values.building) {
      const a = out.values.land, b = out.values.building;
      out.values.total = { current: a.current + b.current, prior: a.prior != null && b.prior != null ? a.prior + b.prior : null, quote: "", cite: "", added: true };
    }
    return out;
  }

  const FIELD = { type: "object", additionalProperties: false, required: ["value", "quote", "page"], properties: { value: { type: "string" }, quote: { type: "string" }, page: { type: "integer" } } };
  const VALUE = { type: "object", additionalProperties: false, required: ["current", "prior", "quote", "page"], properties: { current: { type: "string" }, prior: { type: "string" }, quote: { type: "string" }, page: { type: "integer" } } };
  const FIELDS = ["parcel", "owner", "address", "taxYear", "noticeOn", "appealBy", "county"];
  const VALUES = ["land", "building", "total", "assessed"];
  const SCHEMA = { type: "json_schema", json_schema: { name: "property_tax_notice", strict: true, schema: { type: "object", additionalProperties: false, required: [...FIELDS, ...VALUES, "exemptions"], properties: {
    ...Object.fromEntries(FIELDS.map(k => [k, FIELD])), ...Object.fromEntries(VALUES.map(k => [k, VALUE])),
    exemptions: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "quote", "page"], properties: { name: { type: "string" }, quote: { type: "string" }, page: { type: "integer" } } } } } } } };
  function messages(pages) {
    const text = arr(pages).map((p, i) => `--- Page ${i + 1} ---\n${str(p.text)}`).join("\n").slice(0, 16000);
    return [{ role: "system", content: "You read a property tax assessment (or appraised value) notice from its text. Give the parcel or account number, the owner, the property address, the tax year, the date of the notice, a deadline to appeal or protest only if one is printed (as YYYY-MM-DD), and the county name. For the land, building (improvements), total market value and assessed (taxable) value, give this year's amount and last year's if shown. For every item give the exact words from the page that show it (copy them; keep them short) and the page number; leave value, quote and amounts empty for anything not on the notice. List the exemptions shown. Reply with JSON only." },
      { role: "user", content: text }];
  }
  const norm = t => str(t).toLowerCase().replace(/[^a-z0-9]/g, "");
  const pageOf = (pages, quote, page) => { const q = norm(quote); if (q.length < 4) return -1; const i = (page || 0) - 1; if (pages[i] && norm(pages[i].text).includes(q)) return i; return pages.findIndex(p => norm(p.text).includes(q)); };
  const digits = c => String(Math.round(c / 100));
  /** The model's reading, keeping only items whose quote is on the page (and, for amounts, shows the amount) */
  function fromModel(parsed, pages) {
    const p = parsed && typeof parsed === "object" ? parsed : {};
    const out = { fields: {}, values: {}, exemptions: [], exemptionsListed: [], quotes: {} };
    for (const k of FIELDS) {
      const x = p[k] || {}, i = pageOf(pages, x.quote, x.page);
      let v = one(x.value, 120);
      if (k === "noticeOn" || k === "appealBy") v = isoDate(v);
      if (k === "taxYear") v = (v.match(/20\d{2}/) || [""])[0];
      if (i < 0 || !v) continue;
      if (k === "county") out.county = v.replace(/\s+county$/i, ""); else out.fields[k] = v;
      out.quotes[k] = { quote: one(x.quote, 200), cite: pages[i].cite || "" };
    }
    for (const k of VALUES) {
      const x = p[k] || {}, i = pageOf(pages, x.quote, x.page), current = cents(x.current), prior = cents(x.prior);
      if (i < 0 || current == null || !norm(x.quote).includes(digits(current).slice(0, 2))) continue;
      out.values[k] = { current, prior: prior != null && norm(x.quote).includes(digits(prior).slice(0, 2)) ? prior : null, quote: one(x.quote, 200), cite: pages[i].cite || "" };
    }
    for (const x of arr(p.exemptions)) {
      const i = pageOf(pages, x.quote, x.page); if (i < 0 || !one(x.name)) continue;
      out.exemptionsListed.push(one(x.name, 120));
      for (const [k, re] of EXEMPT) if (re.test(`${x.name} ${x.quote}`) && !out.exemptions.some(e => e.key === k)) out.exemptions.push({ key: k, quote: one(x.quote, 200), cite: pages[i].cite || "" });
    }
    return out;
  }
  /** Fills the text reader's gaps with the model's reading, or the other way round */
  function merge(a, b) {
    return { fields: { ...b.fields, ...a.fields }, values: { ...b.values, ...a.values }, quotes: { ...b.quotes, ...a.quotes }, county: a.county || b.county || "",
      exemptions: a.exemptions.length ? a.exemptions : b.exemptions, exemptionsListed: a.exemptionsListed.length ? a.exemptionsListed : b.exemptionsListed };
  }

  /** The change from last year in dollars and percent, per value */
  function change(v) {
    if (!v || v.prior == null || v.current == null) return null;
    return { dollars: v.current - v.prior, percent: v.prior ? Math.round(((v.current - v.prior) / v.prior) * 1000) / 10 : null };
  }
  const found = r => r && (Object.keys(r.fields).length + Object.keys(r.values).length) > 0;

  /** What confirming sets in Property tax appeal: only what was read; the appeal period stays the user's entry */
  function toFields(r) {
    const f = {}, F = r.fields;
    for (const k of ["parcel", "owner", "address", "taxYear", "noticeOn", "appealBy"]) if (F[k]) f[k] = F[k];
    if (r.county) f.county = r.county;
    if (r.values.total) { f.noticeValue = r.values.total.current / 100; if (r.values.total.prior != null) f.lastYear = r.values.total.prior / 100; }
    if (r.exemptions.length) f.exemptions = Object.fromEntries(r.exemptions.map(x => [x.key, "claimed"]));
    return f;
  }
  /** Confirms a reading into caseData.propertyTax (through PropertyTax.set) and keeps where it came from */
  function apply(caseData, r, PropertyTax, { exhibitUid = "", cite = "", readBy = "text", today = todayIso() } = {}) {
    if (!found(r)) return { error: "Nothing was read from the notice." };
    const res = PropertyTax.set(caseData, toFields(r));
    if (res.error) return res;
    caseData.propertyTax.notice = { exhibitUid, cite, readBy, readOn: today, values: r.values, quotes: r.quotes, exemptionsListed: r.exemptionsListed };
    return { record: PropertyTax.read(caseData), deadline: !!r.fields.appealBy };
  }

  return { isoDate, readText, SCHEMA, messages, fromModel, merge, change, found, toFields, apply, money, VALUES, FIELDS };
});
