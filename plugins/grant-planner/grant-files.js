// Grant planner plugin: the grant's own files (the funder's notice, quotes, the award or decline letter). Reads them
// into suggestions a person accepts, like discovery: the notice gives the deadline, cap, match, indirect rate, who can
// apply, the sections the application needs, how it's scored, what costs are and aren't allowed, and each "must";
// a quote gives budget lines. A model reads the pages when AI is on; without one, a plain scan of the text still
// finds the dates, dollar amounts and percentages, each with the page it came from. No page code here.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GrantFiles = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const ROLES = [
    { id: "notice", label: "Notice of funding / guidelines" },
    { id: "application", label: "Application form" },
    { id: "quote", label: "Quote or estimate" },
    { id: "budget", label: "Budget form" },
    { id: "letter", label: "Letter of support" },
    { id: "award", label: "Award or decline letter" },
    { id: "other", label: "Other" }
  ];
  const str = v => (v == null ? "" : String(v)).trim();
  const num = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? n : 0; };
  const newId = p => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const pageText = p => str(p && (p.rawText || p.textExtract || p.extractedText || p.text));
  const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

  /** Guesses what a file is from its name and first pages */
  function guessRole(name, text) {
    const t = `${str(name)} ${str(text).slice(0, 4000)}`.toLowerCase();
    if (/notice of funding|nofo\b|funding opportunity|request for (applications|proposals)|\brfa\b|\brfp\b|program guidelines|solicitation|application guidelines|grant guidelines|eligib/.test(t)) return "notice";
    if (/congratulations|award(ed)? (letter|notice|agreement)|pleased to inform|not (been )?selected|regret to inform|unable to fund/.test(t)) return "award";
    if (/\bquot(e|ation)\b|\bestimate\b|valid (for|until)|\bsubtotal\b|unit price|\bqty\b/.test(t)) return "quote";
    if (/letter of (support|commitment)/.test(t)) return "letter";
    if (/budget (form|worksheet|justification)|sf-?424a/.test(t)) return "budget";
    if (/application form|applicant information|sf-?424\b/.test(t)) return "application";
    return "other";
  }

  /** The grant's files, made if missing: [{ uid, role }] */
  function docsOf(grant) {
    if (!Array.isArray(grant.docs)) grant.docs = [];
    return grant.docs;
  }

  function attach(grant, uid, role) {
    const list = docsOf(grant);
    const r = ROLES.some(x => x.id === role) ? role : "other";
    const had = list.find(d => d.uid === uid);
    if (had) { had.role = r; return had; }
    const d = { uid: str(uid), role: r, read: false };
    list.push(d);
    return d;
  }

  function detach(grant, uid) {
    const list = docsOf(grant), i = list.findIndex(d => d.uid === uid);
    if (i < 0) return false;
    list.splice(i, 1);
    return true;
  }

  /** Splits pages into pieces under maxChars, each line tagged with its page, for a small model's context */
  function chunks(pages, maxChars = 9000) {
    const out = [];
    let cur = { from: 0, to: 0, text: "" };
    (pages || []).forEach((p, i) => {
      let t = pageText(p);
      if (!t) return;
      while (t.length) {
        const room = maxChars - cur.text.length - 20;
        if (room < 800 && cur.text) { out.push(cur); cur = { from: 0, to: 0, text: "" }; continue; }
        const part = t.slice(0, Math.max(room, 800));
        t = t.slice(part.length);
        if (!cur.text) cur.from = i + 1;
        cur.to = i + 1;
        cur.text += `[Page ${i + 1}]\n${part}\n`;
      }
    });
    if (cur.text) out.push(cur);
    return out;
  }

  // ---- A plain scan, no model -------------------------------------------------------------------------------------

  function isoFrom(s) {
    let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
    if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    m = s.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(\d{4})\b/i);
    if (m) return `${m[3]}-${String(MONTHS.indexOf(m[1].toLowerCase()) + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    return "";
  }
  const dollars = s => { const m = s.match(/\$\s?([\d,]+(?:\.\d{2})?)(\s?(?:million|m\b|k\b))?/i); if (!m) return 0; let n = num(m[1]); if (/million|m\b/i.test(m[2] || "")) n *= 1e6; else if (/k\b/i.test(m[2] || "")) n *= 1e3; return n; };

  /** Finds the deadline, cap, match and indirect rate in a notice's text, each with its page and the words */
  function scanNotice(pages) {
    const found = {};
    const put = (field, value, page, quote) => { if (value && !found[field]) found[field] = { field, value, page, quote: quote.slice(0, 220) }; };
    (pages || []).forEach((p, i) => {
      const lines = pageText(p).split(/\n|(?<=[.;])\s+/);
      for (const raw of lines) {
        const l = raw.replace(/\s+/g, " ").trim();
        if (!l) continue;
        if (/(deadline|due|must be (received|submitted)|submitted (by|no later)|close[sd]?\b|closing date|applications? accepted (until|through))/i.test(l)) put("deadline", isoFrom(l), i + 1, l);
        if (/(maximum|up to|not (to )?exceed|award ceiling|no more than|cap\b|ceiling)/i.test(l) && /\$/.test(l) && /award|grant|request|funding|project/i.test(l)) put("cap", dollars(l.slice(l.search(/maximum|up to|not (to )?exceed|ceiling|no more than|cap\b/i))), i + 1, l);
        const mm = l.match(/(\d{1,3})\s?%[^.]{0,60}?(match|cost[- ]share)|(match|cost[- ]share)[^.]{0,60}?(\d{1,3})\s?%/i);
        if (mm) {
          const pct = num(mm[1] || mm[4]);
          put("match", pct, i + 1, l);
          put("matchType", /of the (total|project)/i.test(l) ? "percent-total" : /of the (grant|award|federal|requested)/i.test(l) ? "percent-grant" : "percent-total", i + 1, l);
        } else if (/(no (cost[- ]share|match)|match(ing)? (is )?not required)/i.test(l)) put("matchType", "none", i + 1, l);
        const ir = l.match(/indirect[^.]{0,80}?(\d{1,2}(?:\.\d+)?)\s?%|(\d{1,2}(?:\.\d+)?)\s?%[^.]{0,40}?indirect/i);
        if (ir) put("indirectRate", num(ir[1] || ir[2]), i + 1, l);
      }
    });
    return Object.values(found);
  }

  /** Budget lines from a quote's text: "2 Walk-in cooler $6,000.00 $12,000.00", "Labeler ... $600" */
  function scanQuote(pages, { vendor = "" } = {}) {
    const items = [];
    (pages || []).forEach((p, i) => {
      for (const raw of pageText(p).split("\n")) {
        const l = raw.replace(/\s+/g, " ").trim();
        if (!l || /\b(sub)?total\b|\btax\b|\bshipping\b|\bbalance\b|\bdeposit\b|\bpayment\b/i.test(l)) continue;
        const amounts = [...l.matchAll(/\$?\s?(\d{1,3}(?:,\d{3})*(?:\.\d{2}))\b/g)].map(m => num(m[1]));
        if (!amounts.length) continue;
        const qm = l.match(/^(\d{1,4})\s+(?:x\s+)?([A-Za-z].*?)\s+\$?\s?\d[\d,]*\.\d{2}\b/);
        const desc = (qm ? qm[2] : l.replace(/\$?\s?\d[\d,]*\.\d{2}.*/, "")).replace(/[\s.:-]+$/, "").trim();
        if (desc.length < 3 || !/[a-z]/i.test(desc)) continue;
        const qty = qm ? num(qm[1]) || 1 : 1;
        const unitCost = amounts.length >= 2 ? amounts[amounts.length - 2] : amounts[0] / qty;
        items.push({ category: guessCategory(desc), description: desc.slice(0, 200), qty, unitCost: Math.round(unitCost * 100) / 100, vendor, page: i + 1 });
      }
    });
    return items.slice(0, 60);
  }

  function guessCategory(desc) {
    const d = str(desc).toLowerCase();
    if (/install|labor|consult|engineer|design|service|contract/.test(d)) return "contractual";
    if (/build|construct|foundation|concrete|tunnel|barn|well\b|greenhouse|roof/.test(d)) return "construction";
    if (/mile|hotel|lodging|airfare|travel/.test(d)) return "travel";
    if (/train|course|workshop|class|certif/.test(d)) return "training";
    if (/seed|feed|crate|bag|box|packag|fenc|wire|hose|fertil|supply|supplies/.test(d)) return "supplies";
    if (/tractor|cooler|freezer|pump|machine|mower|tiller|labeler|scale|generator|panel|system|unit|equipment|trailer/.test(d)) return "equipment";
    return "other";
  }

  // ---- Reading with a model ---------------------------------------------------------------------------------------

  const cite = { type: "integer", description: "The [Page N] the words are on" };
  const NOTICE_SCHEMA = { type: "json_schema", json_schema: { name: "grant_notice", strict: true, schema: {
    type: "object", additionalProperties: false,
    required: ["funder", "program", "deadline", "cap", "matchType", "match", "indirectRate", "eligibility", "sections", "scoring", "allowed", "unallowed", "requirements"],
    properties: {
      funder: { type: "string" }, program: { type: "string" },
      deadline: { type: "object", additionalProperties: false, required: ["date", "page"], properties: { date: { type: "string", description: "YYYY-MM-DD, empty if not in this text" }, page: cite } },
      cap: { type: "object", additionalProperties: false, required: ["amount", "page"], properties: { amount: { type: "number", description: "Most one applicant can ask for, 0 if not in this text" }, page: cite } },
      matchType: { type: "string", enum: ["", "none", "percent-total", "percent-grant", "amount"] },
      match: { type: "object", additionalProperties: false, required: ["value", "page"], properties: { value: { type: "number", description: "Percent or dollars, 0 if none or not stated" }, page: cite } },
      indirectRate: { type: "object", additionalProperties: false, required: ["percent", "page"], properties: { percent: { type: "number" }, page: cite } },
      eligibility: { type: "array", maxItems: 8, items: { type: "object", additionalProperties: false, required: ["text", "page"], properties: { text: { type: "string" }, page: cite } } },
      sections: { type: "array", maxItems: 15, items: { type: "object", additionalProperties: false, required: ["title", "limit", "page"], properties: { title: { type: "string" }, limit: { type: "string", description: "Page or word limit, empty if none" }, page: cite } } },
      scoring: { type: "array", maxItems: 12, items: { type: "object", additionalProperties: false, required: ["criterion", "points", "page"], properties: { criterion: { type: "string" }, points: { type: "number" }, page: cite } } },
      allowed: { type: "array", maxItems: 12, items: { type: "string" } },
      unallowed: { type: "array", maxItems: 12, items: { type: "string" } },
      requirements: { type: "array", maxItems: 15, items: { type: "object", additionalProperties: false, required: ["text", "page"], properties: { text: { type: "string", description: "Something the applicant must do or attach" }, page: cite } } }
    } } } };

  function noticeMessages(chunk) {
    return [
      { role: "system", content: "You read part of a grant's notice of funding (guidelines). Copy what it says; don't guess or use outside knowledge. Leave a field empty or 0 when this part doesn't say it. Cite the [Page N] for each. Requirements are things the applicant must do or attach (registrations, letters, forms, quotes). Reply with JSON only." },
      { role: "user", content: `Pages ${chunk.from}-${chunk.to}:\n\n${chunk.text}` }
    ];
  }

  /** Cleans one reply and merges the pieces: the first value wins for a single field, lists are joined */
  function mergeNotice(replies) {
    const out = { fields: [], eligibility: [], sections: [], scoring: [], allowed: [], unallowed: [], requirements: [] };
    const seen = new Set();
    const addF = (field, value, page) => { if (value === "" || value === 0 || value == null || out.fields.some(f => f.field === field)) return; out.fields.push({ field, value, page: Number(page) || 0 }); };
    const uniq = (list, key, item) => { const k = `${list}:${str(key).toLowerCase().replace(/\W+/g, " ").trim()}`; if (!str(key) || seen.has(k)) return; seen.add(k); out[list].push(item); };
    for (const r of replies || []) {
      if (!r || typeof r !== "object") continue;
      addF("funder", str(r.funder).slice(0, 200), 0);
      addF("program", str(r.program).slice(0, 200), 0);
      if (r.deadline && /^\d{4}-\d{2}-\d{2}$/.test(str(r.deadline.date))) addF("deadline", str(r.deadline.date), r.deadline.page);
      if (r.cap) addF("cap", num(r.cap.amount), r.cap.page);
      if (["none", "percent-total", "percent-grant", "amount"].includes(r.matchType)) addF("matchType", r.matchType, r.match && r.match.page);
      if (r.match) addF("match", num(r.match.value), r.match.page);
      if (r.indirectRate) addF("indirectRate", num(r.indirectRate.percent), r.indirectRate.page);
      for (const e of r.eligibility || []) uniq("eligibility", e && e.text, { text: str(e.text).slice(0, 400), page: Number(e.page) || 0 });
      for (const s of r.sections || []) uniq("sections", s && s.title, { title: str(s.title).slice(0, 160), limit: str(s.limit).slice(0, 60), page: Number(s.page) || 0 });
      for (const s of r.scoring || []) uniq("scoring", s && s.criterion, { criterion: str(s.criterion).slice(0, 200), points: num(s.points), page: Number(s.page) || 0 });
      for (const a of r.allowed || []) uniq("allowed", a, str(a).slice(0, 200));
      for (const a of r.unallowed || []) uniq("unallowed", a, str(a).slice(0, 200));
      for (const q of r.requirements || []) uniq("requirements", q && q.text, { text: str(q.text).slice(0, 300), page: Number(q.page) || 0 });
    }
    return out;
  }

  /** What a plain scan found, in the same shape as a model's reading */
  function noticeFromScan(pages) {
    const out = mergeNotice([]);
    for (const f of scanNotice(pages)) out.fields.push({ field: f.field, value: f.value, page: f.page, quote: f.quote });
    return out;
  }

  const QUOTE_SCHEMA = { type: "json_schema", json_schema: { name: "grant_quote", strict: true, schema: {
    type: "object", additionalProperties: false, required: ["vendor", "items"],
    properties: {
      vendor: { type: "string" },
      items: { type: "array", maxItems: 40, items: { type: "object", additionalProperties: false, required: ["description", "qty", "unitCost", "category", "page"], properties: {
        description: { type: "string" }, qty: { type: "number" }, unitCost: { type: "number" },
        category: { type: "string", enum: ["equipment", "supplies", "personnel", "contractual", "construction", "travel", "training", "other"] }, page: cite } } }
    } } } };

  function quoteMessages(chunk) {
    return [
      { role: "system", content: "You read a vendor's quote or estimate. List each line the buyer pays for, with quantity and unit price as written. Leave out subtotals, tax, shipping totals and payment terms. Installation or labor is contractual. Reply with JSON only." },
      { role: "user", content: `Pages ${chunk.from}-${chunk.to}:\n\n${chunk.text}` }
    ];
  }

  function cleanQuote(replies) {
    let vendor = "";
    const items = [];
    for (const r of replies || []) {
      if (!r || typeof r !== "object") continue;
      vendor = vendor || str(r.vendor).slice(0, 120);
      for (const it of r.items || []) {
        const d = str(it && it.description);
        if (d.length < 2 || !num(it.unitCost)) continue;
        if (items.some(x => x.description.toLowerCase() === d.toLowerCase() && x.unitCost === num(it.unitCost))) continue;
        items.push({ category: it.category || guessCategory(d), description: d.slice(0, 200), qty: num(it.qty) || 1, unitCost: num(it.unitCost), page: Number(it.page) || 0 });
      }
    }
    items.forEach(i => { i.vendor = vendor; });
    return { vendor, items };
  }

  // ---- Applying what a person accepts ----------------------------------------------------------------------------

  /** Adds the accepted parts of a notice reading to the grant. picked: { fields: [field], sections, scoring,
   *  requirements, eligibility, allowed, unallowed: arrays of indexes } or "all". Returns what changed, counted. */
  function applyNotice(grant, reading, picked = "all", { docLabel = "" } = {}) {
    const all = picked === "all";
    const want = (list, i) => all || (Array.isArray(picked && picked[list]) && picked[list].includes(i));
    const changed = { fields: [], sections: 0, scoring: 0, requirements: 0, eligibility: 0, allowed: 0, unallowed: 0 };
    const src = (page) => (docLabel ? `${docLabel}${page ? `, p. ${page}` : ""}` : page ? `p. ${page}` : "");
    reading.fields.forEach((f, i) => {
      if (!(all || (Array.isArray(picked && picked.fields) && (picked.fields.includes(f.field) || picked.fields.includes(i))))) return;
      grant[f.field] = f.value;
      if (!grant.sources || typeof grant.sources !== "object") grant.sources = {};
      grant.sources[f.field] = src(f.page);
      changed.fields.push(f.field);
    });
    const push = (key, list, make, same) => list.forEach((x, i) => {
      if (!want(key, i)) return;
      if (!Array.isArray(grant[key])) grant[key] = [];
      if (grant[key].some(y => same(y, x))) return;
      grant[key].push(make(x));
      changed[key]++;
    });
    const low = s => str(s).toLowerCase();
    push("sections", reading.sections, s => ({ id: newId("sec"), title: s.title, limit: s.limit, source: src(s.page), status: "todo", text: "" }), (a, b) => low(a.title) === low(b.title));
    push("scoring", reading.scoring, s => ({ criterion: s.criterion, points: s.points, source: src(s.page) }), (a, b) => low(a.criterion) === low(b.criterion));
    push("requirements", reading.requirements, q => ({ id: newId("req"), text: q.text, source: src(q.page), done: false }), (a, b) => low(a.text) === low(b.text));
    push("allowed", reading.allowed, a => a, (a, b) => low(a) === low(b));
    push("unallowed", reading.unallowed, a => a, (a, b) => low(a) === low(b));
    if (reading.eligibility.length) {
      const add = reading.eligibility.filter((e, i) => want("eligibility", i) && !low(grant.eligibility).includes(low(e.text)));
      if (add.length) { grant.eligibility = [str(grant.eligibility), ...add.map(e => `${e.text}${e.page ? ` (${src(e.page)})` : ""}`)].filter(Boolean).join("\n").slice(0, 4000); changed.eligibility = add.length; }
    }
    return changed;
  }

  /** A short line for what applyNotice changed */
  function changedText(c) {
    const parts = [];
    if (c.fields.length) parts.push(`${c.fields.length} detail${c.fields.length === 1 ? "" : "s"}`);
    for (const [k, w] of [["sections", "section"], ["requirements", "requirement"], ["scoring", "scoring criterion"], ["eligibility", "eligibility rule"], ["allowed", "allowed cost"], ["unallowed", "cost not allowed"]])
      if (c[k]) parts.push(`${c[k]} ${c[k] === 1 ? w : w === "scoring criterion" ? "scoring criteria" : w === "cost not allowed" ? "costs not allowed" : `${w}s`}`);
    return parts.length ? `Added ${parts.join(", ")}.` : "Nothing new to add.";
  }

  return { ROLES, guessRole, docsOf, attach, detach, chunks, scanNotice, scanQuote, guessCategory, NOTICE_SCHEMA, noticeMessages, mergeNotice, noticeFromScan, QUOTE_SCHEMA, quoteMessages, cleanQuote, applyNotice, changedText, pageText };
});
