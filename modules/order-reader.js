// Court orders (#1235): when an order or ruling comes in, read what it requires. Its title, the date entered, the
// judge, what was granted or denied; each requirement (who must do what, and by when: a date, "within N days of
// this order", or "before the hearing"); and any dates it sets (a hearing, a conference, trial). The text reader
// goes first and the model fills in the rest; a model's requirement or date is kept only if its quote is on the
// page. Every field goes to To check with its words. A requirement or date goes on the calendar once it's checked
// there at its current value (or the whole order was confirmed), cited to the order's page.
// Pure logic: shared with Node tests.
//   caseData.orders = [{ id, exhibitUid, cite, readBy, readOn, fields: { title, entered, judge, outcome }, quotes,
//     reqs: [{ who, what, due, within: { days, court, from }, before, quote, cite }], dates: [{ what, date, time, quote, cite }],
//     confirmed, rulingId }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OrderReader = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const str = v => (v == null ? "" : String(v));
  const one = (v, max = 200) => str(v).replace(/\s+/g, " ").trim().slice(0, max);
  const arr = v => (Array.isArray(v) ? v : []);
  const norm = v => str(v).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const clerk = () => (typeof module === "object" && module.exports ? require("./clerk-dates") : self.ClerkDates);
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const WORDS = { one: 1, two: 2, three: 3, five: 5, seven: 7, ten: 10, fourteen: 14, fifteen: 15, twenty: 20, "twenty-one": 21, thirty: 30, forty: 40, "forty-five": 45, sixty: 60, ninety: 90 };
  const DATE = "(\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}|\\d{4}-\\d{2}-\\d{2}|[A-Za-z]{3,9}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{1,2}(?:st|nd|rd|th)?\\s+day\\s+of\\s+[A-Za-z]{3,9},?\\s+\\d{4})";
  const NUM = "(\\d{1,3}|one|two|three|five|seven|ten|fourteen|fifteen|twenty|twenty-one|thirty|forty|forty-five|sixty|ninety)";

  function isoDate(v) {
    const s = one(v);
    let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/); if (m) return m[0];
    m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/); if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+day\s+of\s+([A-Za-z]{3})[a-z]*,?\s+(\d{4})\b/i); if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    m = s.match(/\b([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/); if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    return "";
  }
  const days = w => Number(w) || WORDS[str(w).toLowerCase()] || 0;
  function addDays(iso, n) { const d = new Date(`${iso}T12:00:00Z`); if (Number.isNaN(d.getTime())) return ""; d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

  /** The order's text as sentences, each with its page's cite; numbered paragraphs and line breaks inside one are joined */
  function sentences(pages) {
    const out = [];
    arr(pages).forEach((p, i) => {
      const cite = p.cite || `Pg ${i + 1}`;
      // A heading in capitals is its own line; so is each numbered paragraph
      const text = str(p.text).replace(/\r/g, "").split("\n").map(l => (/[A-Z]{3}/.test(l) && !/[a-z]/.test(l) ? `\n${l}\n` : l)).join("\n")
        .replace(/([a-z,;])\n(?=[a-z(])/g, "$1 ");
      for (const block of text.split(/\n\s*\n|\n(?=\s*(?:\d{1,2}[.)]\s|[a-z][.)]\s|(?:IT IS|ORDERED|SO ORDERED)\b))/)) {
        for (const s of block.replace(/\n/g, " ").split(/(?<=[.;])\s+(?=[A-Z(])/)) { const t = one(s, 600); if (t.length >= 8) out.push({ text: t, cite }); }
      }
    });
    return out;
  }

  const REQ_VERB = /\b(?:shall|must|is\s+(?:hereby\s+)?(?:ordered|directed|required)\s+to|are\s+(?:hereby\s+)?(?:ordered|directed|required)\s+to|will)\b/i;
  const TIMING = [
    // within N days of this order / of entry / of service
    [new RegExp(`\\bwithin\\s+${NUM}\\s*(?:\\(\\d+\\)\\s*)?(calendar\\s+|court\\s+|business\\s+)?days?\\s+(?:of|from|after)\\s+(?:the\\s+)?(?:date\\s+of\\s+)?(?:entry\\s+of\\s+)?(this\\s+order|entry|the\\s+entry|service|the\\s+date\\s+hereof|this\\s+date|today)?`, "i"),
      m => ({ within: { days: days(m[1]), court: /court|business/i.test(m[2] || ""), from: /service/i.test(m[3] || "") ? "service" : "entry" } })],
    [new RegExp(`\\b(?:on\\s+or\\s+before|no\\s+later\\s+than|not\\s+later\\s+than|by|before)\\s+${DATE}`, "i"), m => ({ due: isoDate(m[1]) })],
    [new RegExp(`\\b(?:at\\s+least\\s+${NUM}\\s+days?\\s+)?(?:before|prior\\s+to)\\s+the\\s+(hearing|conference|trial|status\\s+conference)`, "i"), m => ({ before: m[2].toLowerCase(), beforeDays: m[1] ? days(m[1]) : 0 })]
  ];
  const SETS = new RegExp(`\\b(hearing|status\\s+conference|pretrial\\s+conference|scheduling\\s+conference|settlement\\s+conference|conference|oral\\s+argument|trial|mediation|show\\s+cause\\s+hearing)\\b[^.;]{0,120}?\\b(?:is\\s+|are\\s+|shall\\s+be\\s+|will\\s+be\\s+)?(?:set|reset|scheduled|rescheduled|continued|held|conducted)\\b[^.;]{0,40}?\\b(?:for|on|to)\\s+${DATE}(?:[^.;]{0,12}?\\bat\\s+(\\d{1,2}(?::\\d{2})?\\s*[ap]\\.?m\\.?))?`, "i");
  const SETS2 = new RegExp(`\\bset\\s+(?:this\\s+matter\\s+|the\\s+motion\\s+)?for\\s+(?:a\\s+)?(hearing|status\\s+conference|conference|trial|oral\\s+argument)\\s+on\\s+${DATE}(?:[^.;]{0,12}?\\bat\\s+(\\d{1,2}(?::\\d{2})?\\s*[ap]\\.?m\\.?))?`, "i");
  const OUTCOME = /\b(GRANTED\s+IN\s+PART\s+AND\s+DENIED\s+IN\s+PART|GRANTED\s+in\s+part\s+and\s+DENIED\s+in\s+part|GRANTED|DENIED|DISMISSED(?:\s+WITH(?:OUT)?\s+PREJUDICE)?|SUSTAINED|OVERRULED|STRICKEN|STRUCK|MOOT)\b/;
  const cap = s => (s ? `${s[0].toUpperCase()}${s.slice(1)}` : "");

  /** Who must do it: the words before shall / must / is ordered to, without "IT IS FURTHER ORDERED that" */
  function whoOf(s, at) {
    let before = s.slice(0, at).replace(/^.*\b(?:ORDERED|ADJUDGED|DECREED)\b[^A-Za-z]*(?:that\s+)?/i, "").replace(/^\s*(?:\d{1,2}[.)]|[a-z][.)])\s*/, "");
    before = before.replace(/^(?:accordingly|further(?:more)?|additionally|therefore)\s*,?\s*/i, "").replace(/,[^,]*,\s*$/, "").trim();
    const words = before.split(/\s+/).filter(Boolean);
    return one(words.slice(-8).join(" "), 80).replace(/^(?:that|and|the)\s+/i, m => (/the/i.test(m) ? m : ""));
  }

  /** pages [{ text, cite }] → { fields, quotes, reqs, dates } */
  function readText(pages) {
    const out = { fields: {}, quotes: {}, reqs: [], dates: [] };
    const ps = arr(pages);
    // Title: the first line that names the order
    for (const [i, p] of ps.entries()) {
      const line = str(p.text).split("\n").map(l => l.trim()).find(l => /\bORDER\b|^(?:Order|Memorandum\s+(?:Opinion|Decision)|Judgment|Ruling)\b/.test(l) && l.length <= 200 && !/IT IS|SO ORDERED/.test(l));
      if (line) { out.fields.title = one(line, 160); out.quotes.title = { quote: one(line, 240), cite: p.cite || `Pg ${i + 1}` }; break; }
    }
    // Entered: "Entered:", "Date entered", "Dated", "Signed", or "this 3rd day of March, 2026"
    const enteredRe = new RegExp(`(?:\\b(?:entered|date\\s+entered|filed|dated|signed|so\\s+ordered)\\b[^\\n]{0,40}?|\\bthis\\s+)${DATE}`, "i");
    for (const [i, p] of ps.entries()) {
      const m = str(p.text).match(enteredRe);
      if (m && isoDate(m[1])) { out.fields.entered = isoDate(m[1]); out.quotes.entered = { quote: one(m[0], 240), cite: p.cite || `Pg ${i + 1}` }; }
    }
    // Judge: "/s/ Name" or a name next to Judge / Justice / Magistrate near the end
    for (let i = ps.length - 1; i >= 0 && !out.fields.judge; i--) {
      const lines = str(ps[i].text).split("\n").map(l => l.trim()).filter(Boolean);
      for (let j = lines.length - 1; j >= 0; j--) {
        const l = lines[j];
        if (!/\b(judge|justice|magistrate|commissioner)\b/i.test(l) || /\bORDERED\b/.test(l) || l.length > 120) continue;
        let name = "";
        let m = l.match(/\b(?:[Jj]udge|JUDGE|[Jj]ustice|JUSTICE)\s+((?:[A-Z][\w.'’-]*\s+){0,3}[A-Z][\w'’-]+)\s*$/);
        if (m) name = m[1];
        else if ((m = l.match(/^(?:\/s\/\s*)?(?:hon(?:orable)?\.?\s+)?([A-Z][\w.'’-]*(?:\s+[A-Z][\w.'’-]*){1,3})\s*,/i)) && !/judge|court|district/i.test(m[1])) name = m[1];
        else if (j > 0) name = lines[j - 1].replace(/^\/s\/\s*/, "").replace(/^_+$/, "").replace(/^(?:hon(?:orable)?\.?\s+)/i, "").trim();
        if (name && /^[A-Z]/.test(name) && name.split(/\s+/).length <= 5 && !/\d|ORDER|court/i.test(name)) {
          out.fields.judge = one(name.replace(/^(?:hon(?:orable)?\.?\s+)/i, ""), 80);
          out.quotes.judge = { quote: one(j > 0 && !m ? `${lines[j - 1]} ${l}` : l, 240), cite: ps[i].cite || `Pg ${i + 1}` };
          break;
        }
      }
    }
    const ss = sentences(ps);
    // What was granted or denied: the first sentence with GRANTED / DENIED…
    for (const s of ss) {
      const m = s.text.match(OUTCOME);
      if (m && !/\bif\b|\bunless\b/i.test(s.text.slice(0, m.index))) { out.fields.outcome = one(s.text, 240); out.quotes.outcome = { quote: one(s.text, 240), cite: s.cite }; break; }
    }
    // Requirements and dates set
    for (const s of ss) {
      const set = s.text.match(SETS) || s.text.match(SETS2);
      if (set && isoDate(set[2])) {
        out.dates.push({ what: cap(set[1].toLowerCase().replace(/\s+/g, " ")), date: isoDate(set[2]), time: one(set[3] || "", 20), quote: one(s.text, 300), cite: s.cite });
        continue;
      }
      const v = s.text.match(REQ_VERB);
      if (!v) continue;
      let timing = null, tm = null;
      for (const [re, take] of TIMING) { const m = s.text.match(re); if (m) { const t = take(m); if ((t.within && t.within.days) || t.due || t.before) { timing = t; tm = m; break; } } }
      if (!timing) continue;
      const whatStart = v.index + v[0].length;
      let what = s.text.slice(whatStart).replace(tm[0], " ").replace(/\s+([.,;])/g, "$1").replace(/[\s.;,]+$/, "");
      what = one(what.replace(/^\s*(?:to\s+)?/, ""), 200);
      out.reqs.push({ who: whoOf(s.text, v.index), what, due: timing.due || "", within: timing.within || null, before: timing.before || "", beforeDays: timing.beforeDays || 0, quote: one(s.text, 300), cite: s.cite });
    }
    return out;
  }

  /** When a requirement is due: a date, counted from entry, or the date of the hearing it comes before */
  function due(order, req) {
    if (!req) return "";
    if (ISO.test(str(req.due))) return req.due;
    const f = (order && order.fields) || {};
    if (req.within && req.within.days && req.within.from === "entry" && ISO.test(str(f.entered))) {
      const C = clerk();
      if (req.within.court && C) return C.addCourtDays(f.entered, req.within.days);
      const counted = addDays(f.entered, req.within.days);
      return C ? C.rollToCourtDay(counted).date : counted;
    }
    if (req.before) {
      const d = arr(order && order.dates).find(x => norm(x.what).includes(norm(req.before).split(" ")[0]) && ISO.test(str(x.date)));
      if (d) { const back = req.beforeDays ? addDays(d.date, -req.beforeDays) : d.date; const C = clerk(); return C && req.beforeDays ? C.rollToCourtDay(back, -1).date : back; }
    }
    return "";
  }
  /** How the due date was found, in words */
  function dueHow(order, req) {
    if (!req) return "";
    if (ISO.test(str(req.due))) return "the date in the order";
    if (req.within && req.within.days) {
      if (req.within.from === "service") return `${req.within.days} days from service; enter the date it was served`;
      const entered = order && order.fields && ISO.test(str(order.fields.entered)) ? order.fields.entered : "", C = clerk();
      const roll = entered && !req.within.court && C ? C.rollToCourtDay(addDays(entered, req.within.days)) : null;
      return `${req.within.days} ${req.within.court ? "court " : ""}days from entry${entered ? ` on ${entered}` : "; enter the date it was entered"}${roll && roll.rolled ? `; ${roll.from} is ${roll.reason}, so it moves to the next court day` : ""}`;
    }
    if (req.before) return req.beforeDays ? `${req.beforeDays} days before the ${req.before}` : `before the ${req.before}`;
    return "";
  }

  const SCHEMA = { type: "json_schema", json_schema: { name: "court_order", schema: { type: "object", properties: {
    title: { type: "string" }, entered: { type: "string" }, judge: { type: "string" }, outcome: { type: "string" },
    requirements: { type: "array", items: { type: "object", properties: { who: { type: "string" }, what: { type: "string" }, due: { type: "string" }, within_days: { type: "number" },
      from: { type: "string", enum: ["entry", "service"] }, before: { type: "string" }, quote: { type: "string" }, page: { type: "number" } }, required: ["what", "quote"] } },
    dates: { type: "array", items: { type: "object", properties: { what: { type: "string" }, date: { type: "string" }, time: { type: "string" }, quote: { type: "string" }, page: { type: "number" } }, required: ["what", "date", "quote"] } },
    quotes: { type: "array", items: { type: "object", properties: { field: { type: "string" }, quote: { type: "string" }, page: { type: "number" } }, required: ["field", "quote"] } } },
    required: ["requirements", "dates", "quotes"] } } };
  function messages(pages) {
    const body = arr(pages).map((p, i) => `[Page ${i + 1}]\n${str(p.text).slice(0, 7000)}`).join("\n\n").slice(0, 20000);
    return [{ role: "system", content: "Read this court order. Give only what is printed in it: its title, the date it was entered or signed (entered, YYYY-MM-DD), the judge's name, and what was granted or denied in one sentence (outcome). List each thing it requires someone to do (requirements): who must do it, what, and when: a date (due, YYYY-MM-DD), or 'within N days' (within_days = N, from = entry or service), or before a hearing (before = hearing). List each date it sets (dates): a hearing, conference, trial or other event, with its date (YYYY-MM-DD) and time. For every field, requirement and date add the exact words from the order and the page number. Leave out anything not in the order. Reply with JSON only." },
      { role: "user", content: body }];
  }
  /** The page a quote is on (its index), or -1 */
  function pageOf(pages, quote, page) {
    const n = norm(quote); if (n.length < 6) return -1;
    const order = [(Number(page) || 0) - 1, ...arr(pages).map((_, j) => j)];
    const i = order.find(j => pages[j] && norm(pages[j].text).includes(n));
    return i == null ? -1 : i;
  }
  /** The model's answer, keeping only what its quote shows is on the page */
  function fromModel(p, pages) {
    const out = { fields: {}, quotes: {}, reqs: [], dates: [] };
    if (!p || typeof p !== "object") return out;
    const quotes = arr(p.quotes);
    const vals = { title: one(p.title, 160), entered: isoDate(p.entered), judge: one(p.judge, 80), outcome: one(p.outcome, 240) };
    for (const [k, v] of Object.entries(vals)) {
      if (!v) continue;
      const q = quotes.find(x => x && x.field === k); if (!q) continue;
      const i = pageOf(pages, q.quote, q.page); if (i < 0) continue;
      out.fields[k] = v; out.quotes[k] = { quote: one(q.quote, 240), cite: pages[i].cite || "" };
    }
    for (const r of arr(p.requirements)) {
      if (!r || !one(r.what)) continue;
      const i = pageOf(pages, r.quote, r.page); if (i < 0) continue;
      const n = norm(r.quote), d = isoDate(r.due), w = Math.round(Number(r.within_days)) || 0;
      if (d && !norm(pages[i].text).includes(norm(r.due)) && !n.includes(d.slice(0, 4))) continue;
      if (w && !n.includes(String(w)) && !Object.entries(WORDS).some(([word, x]) => x === w && n.includes(word))) continue;
      if (!d && !w && !one(r.before)) continue;
      out.reqs.push({ who: one(r.who, 80), what: one(r.what, 200), due: d, within: w ? { days: w, court: /court|business/i.test(r.quote), from: r.from === "service" ? "service" : "entry" } : null,
        before: one(r.before, 40).toLowerCase(), beforeDays: 0, quote: one(r.quote, 300), cite: pages[i].cite || "" });
    }
    for (const d of arr(p.dates)) {
      const date = isoDate(d && d.date); if (!date || !one(d.what)) continue;
      const i = pageOf(pages, d.quote, d.page); if (i < 0 || !norm(d.quote).includes(date.slice(0, 4))) continue;
      out.dates.push({ what: cap(one(d.what, 60)), date, time: one(d.time, 20), quote: one(d.quote, 300), cite: pages[i].cite || "" });
    }
    return out;
  }
  /** The text's reading first; the model fills empty fields and adds requirements and dates the text missed */
  function merge(text, model) {
    const out = { fields: { ...text.fields }, quotes: { ...text.quotes }, reqs: arr(text.reqs).slice(), dates: arr(text.dates).slice() };
    const m = model || {};
    for (const k of Object.keys(m.fields || {})) if (!out.fields[k]) { out.fields[k] = m.fields[k]; out.quotes[k] = m.quotes[k]; }
    const covered = (list, q) => list.some(x => { const a = norm(x.quote), b = norm(q); return a.includes(b) || b.includes(a); });
    for (const r of arr(m.reqs)) if (!covered(out.reqs, r.quote)) out.reqs.push(r);
    for (const d of arr(m.dates)) if (!out.dates.some(x => x.date === d.date) && !covered(out.dates, d.quote)) out.dates.push(d);
    return out;
  }
  const count = r => Object.keys((r && r.fields) || {}).length + arr(r && r.reqs).length + arr(r && r.dates).length;

  const LABELS = { title: "Order", entered: "Entered", judge: "Judge", outcome: "Ruling" };
  const reqLabel = q => one(`${q.who ? `${q.who}: ` : ""}${q.what}`, 90);

  const list = caseData => (caseData && Array.isArray(caseData.orders) ? caseData.orders : []);
  const find = (caseData, id) => list(caseData).find(o => o.id === id) || null;
  /** Keeps a read order: { order, added } */
  function add(caseData, r, { exhibitUid = "", cite = "", readBy = "text", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    if (!Array.isArray(caseData.orders)) caseData.orders = [];
    const have = caseData.orders.find(o => exhibitUid && o.exhibitUid === exhibitUid);
    const o = have || { id: `OR${caseData.orders.reduce((m, x) => Math.max(m, Number(str(x.id).slice(2)) || 0), 0) + 1}` };
    Object.assign(o, { exhibitUid, cite, readBy, readOn: today, fields: { ...r.fields }, quotes: { ...r.quotes },
      reqs: arr(r.reqs).map(q => ({ ...q, within: q.within ? { ...q.within } : null })), dates: arr(r.dates).map(d => ({ ...d })), confirmed: false });
    if (!have) caseData.orders.push(o);
    return { order: o, added: !have };
  }
  function remove(caseData, id) { const i = list(caseData).findIndex(o => o.id === id); if (i < 0) return { error: `No order ${id}.` }; return { order: caseData.orders.splice(i, 1)[0] }; }
  /** Marks the whole order checked against the paper */
  function confirm(caseData, id, yes = true) { const o = find(caseData, id); if (!o) return { error: `No order ${id}.` }; o.confirmed = !!yes; return { order: o }; }

  /** To check's keys for an order's fields: what's shown there, and the value it was read as */
  function checkFields(o) {
    return [...Object.keys(LABELS).filter(k => o.fields && o.fields[k]).map(k => ({ key: k, value: o.fields[k] })),
      ...arr(o.reqs).map((q, i) => ({ key: `req:${i}`, value: due(o, q) || null })),
      ...arr(o.dates).map((d, i) => ({ key: `date:${i}`, value: d.date }))];
  }
  const same = v => JSON.stringify(v == null ? null : v);
  /** Was this field checked in To check at its current value, or the order confirmed? */
  function checked(caseData, o, key, value) {
    if (o.confirmed) return true;
    const c = caseData && caseData.toCheck && caseData.toCheck[`order:${o.id}:${key}`];
    return !!(c && same(c.value) === same(value));
  }
  /** Calendar entries: each checked requirement with a due date and each checked date it sets, cited to its page */
  function deadlineEntries(caseData) {
    const out = [];
    for (const o of list(caseData)) {
      const name = o.fields.title || `Order ${o.cite}`;
      arr(o.reqs).forEach((q, i) => {
        const d = due(o, q);
        if (!d || !checked(caseData, o, `req:${i}`, d) || q.done) return;
        out.push({ id: `order-${o.id}-r${i}`, type: "order", kind: "order", title: `${cap(q.what) || "Do what the order requires"}${q.who ? ` (${q.who})` : ""}`, due: d,
          rule: `${name} (${q.cite || o.cite}): “${q.quote}” Counted: ${dueHow(o, q)}. Check the order for how it counts days.`,
          servedOn: o.fields.entered || "", method: "", count: 1, steps: [`From ${name}, ${q.cite || o.cite}.`], done: false });
      });
      arr(o.dates).forEach((d, i) => {
        if (!ISO.test(str(d.date)) || !checked(caseData, o, `date:${i}`, d.date)) return;
        out.push({ id: `order-${o.id}-d${i}`, type: "court", kind: "order", title: `${d.what}${d.time ? ` at ${d.time}` : ""}`, due: d.date,
          rule: `${name} (${d.cite || o.cite}): “${d.quote}”`, servedOn: "", method: "", count: 1, steps: [`Set by ${name}, ${d.cite || o.cite}.`], done: false });
      });
    }
    return out;
  }
  /** After a ruling: the ruling this order is, with its entered date (keeps rulingId on the order) */
  function rulingFields(o) {
    return { title: one(o.fields.title || `Order ${o.cite}`, 300), kind: /\bjudgment\b/i.test(str(o.fields.title)) ? "judgment" : "order", enteredOn: ISO.test(str(o.fields.entered)) ? o.fields.entered : "", summary: one(o.fields.outcome, 2000) };
  }

  const looksLike = text => /\b(IT\s+IS\s+(?:HEREBY\s+)?ORDERED|SO\s+ORDERED|ORDERED,?\s+ADJUDGED|ORDER\s+(?:GRANTING|DENYING|ON|SETTING|TO|FOR|OF))\b/.test(str(text)) || (/\bORDER\b/.test(str(text)) && /\b(judge|justice|magistrate)\b/i.test(str(text)));
  const summary = caseData => list(caseData).map(o => ({ id: o.id, title: o.fields.title || "", entered: o.fields.entered || "", judge: o.fields.judge || "", outcome: o.fields.outcome || "", cite: o.cite,
    requirements: arr(o.reqs).map(q => ({ who: q.who, what: q.what, due: due(o, q), how: dueHow(o, q), quote: q.quote, cite: q.cite })), dates: arr(o.dates).map(d => ({ what: d.what, date: d.date, time: d.time, cite: d.cite })), confirmed: !!o.confirmed }));

  return { readText, due, dueHow, SCHEMA, messages, fromModel, merge, count, LABELS, reqLabel, list, find, add, remove, confirm, checkFields, checked, deadlineEntries, rulingFields, looksLike, summary, isoDate, sentences };
});
