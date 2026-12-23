// Notices and decision letters (#1211): one reader for "a notice" (a benefits denial, an IRS or state tax notice, a VA
// decision, a FEMA letter, a code violation, an HOA letter, a school discipline letter): who sent it, its date, what
// was decided or asked, any amount, the printed deadline (or "within N days of the date of this notice", worked out
// from the date), how to answer, and the words on the page for each. Suggests the area it belongs in and puts the
// deadline on the calendar with the notice's words as the source. Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NoticeReader = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const str = v => (v == null ? "" : String(v));
  const one = (v, max = 200) => str(v).replace(/\s+/g, " ").trim().slice(0, max);
  const arr = v => (Array.isArray(v) ? v : []);
  const norm = v => str(v).toLowerCase().replace(/[^a-z0-9$]+/g, " ").trim();
  const cents = v => { if (v == null || v === "") return null; const n = Number(str(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(Math.abs(n) * 100) : null; };
  const money = c => (c == null ? "" : `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function isoDate(v) {
    const s = one(v);
    let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/); if (m) return m[0];
    m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/); if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    m = s.match(/\b([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/); if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    return "";
  }
  const addDays = (iso, n, business = false) => {
    const d = new Date(`${iso}T12:00:00Z`); if (Number.isNaN(d.getTime())) return "";
    if (!business) { d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    let left = n; while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) left--; }
    return d.toISOString().slice(0, 10);
  };
  const DATE = "(\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}|\\d{4}-\\d{2}-\\d{2}|[A-Za-z]{3,9}\\.?\\s+\\d{1,2},?\\s+\\d{4})";
  const AMT = "(\\$\\s?\\d[\\d,]*(?:\\.\\d{2})?)";
  const WORDS = { one: 1, two: 2, three: 3, five: 5, seven: 7, ten: 10, fifteen: 15, twenty: 20, thirty: 30, sixty: 60, ninety: 90 };

  // [field, pattern, how to take the value]
  const FIELDS = [
    ["from", /^\s*((?:[A-Z][\w.&'’-]*\s+){0,6}(?:Department|Dept\.?|Agency|Administration|Service|Commission|Division|Office|Bureau|Board|Association|District|Authority|City|County|State)\b[^\n]{0,60})$/m, m => one(m[1], 120)],
    ["from", /^\s*(?:from|issued\s+by|sender)\s*:\s*([^\n]{3,100})$/im, m => one(m[1], 120)],
    ["date", new RegExp(`^\\s*(?:date(?:\\s+of\\s+(?:this\\s+)?(?:notice|letter|decision))?|notice\\s+date|letter\\s+date|date\\s+mailed|mailing\\s+date|decision\\s+date)\\s*:?\\s*${DATE}`, "im"), m => isoDate(m[1])],
    ["decision", /^[^\n]*\b(?:(?:is|are|was|were|has\s+been|have\s+been)\s+(?:denied|approved|terminated|reduced|suspended|disqualified|ineligible|not\s+eligible)|we\s+(?:denied|approved|decided|determined|found|changed)|you\s+(?:are|were)\s+(?:not\s+)?eligible|you\s+owe|we\s+have\s+determined|this\s+is\s+a\s+notice\s+of\s+violation|you\s+(?:are|were)\s+in\s+violation|you\s+were\s+(?:overpaid|suspended|expelled))\b[^\n]*/im, m => one(m[0], 240)],
    ["amount", new RegExp(`\\b(?:amount\\s+(?:due|owed|you\\s+owe)|balance\\s+due|you\\s+owe|overpayment(?:\\s+amount)?|fine|penalty|total\\s+due|total\\s+amount)\\b[^\\n$]{0,30}?${AMT}`, "i"), m => cents(m[1])],
    ["deadline", new RegExp(`\\b(?:by|no\\s+later\\s+than|on\\s+or\\s+before|before|deadline(?:\\s+(?:is|to\\s+\\w+))?\\s*:?|must\\s+be\\s+(?:received|postmarked|filed)\\s+by|due\\s+(?:date|by)\\s*:?)\\s+${DATE}`, "i"), m => isoDate(m[1])],
    ["within", /\bwithin\s+(\d{1,3}|one|two|three|five|seven|ten|fifteen|twenty|thirty|sixty|ninety)\s+(calendar\s+|business\s+|working\s+)?days?\s+(?:of|from|after)\s+(?:the\s+)?(?:date\s+(?:of|on)\s+this\s+(?:notice|letter|decision)|(?:mailing\s+)?date\s+(?:this\s+(?:notice|letter)\s+was\s+mailed|of\s+mailing|shown\s+above|above)|date\s+of\s+(?:this\s+)?(?:notice|letter|decision)|notice\s+date|mailing\s+date)/i,
      m => ({ days: Number(m[1]) || WORDS[m[1].toLowerCase()], business: /business|working/i.test(m[2] || "") })],
    ["answer", /\b(request\s+(?:a|an)\s+(?:fair\s+)?hearing|file\s+(?:an?\s+)?appeal|appeal|ask\s+for\s+reconsideration|request\s+reconsideration|notice\s+of\s+disagreement|request\s+(?:a\s+)?review|pay\s+(?:the|this)\s+(?:amount|balance)|correct\s+the\s+violation|respond|reply|contact\s+us)\b/i, m => one(m[1], 60).toLowerCase()]
  ];

  // Where a notice belongs: [area, open function, signs]. The best score wins.
  const AREAS = [
    ["Overpayment", "openOverpayment", [/\boverpay(?:ment|ed)\b/i]],
    ["Unemployment appeal", "openUnemploymentAppeal", [/\bunemployment\b/i, /\bclaimant\b/i, /\bemployment\s+security\b|\bdepartment\s+of\s+labor\b|\bworkforce\b/i, /\bweekly\s+benefit\b|\bseparation\b|\bmisconduct\b/i]],
    ["IRS notice", "openIrsNotice", [/\binternal\s+revenue\s+service\b|\bIRS\b/, /\b(CP|LTR)\s?\d{2,4}\b/, /\btax\s+(?:year|return|period)\b/i, /\bdepartment\s+of\s+(?:revenue|taxation)\b|\bfranchise\s+tax\b/i]],
    ["VA appeal", "openVaAppeal", [/\bveterans?\s+affairs\b|\bVA\b/, /\bservice[-\s]connect/i, /\bdisability\s+rating\b|\bhigher[-\s]level\s+review\b|\bsupplemental\s+claim\b|\bboard\s+of\s+veterans\b/i]],
    ["Disaster aid", "openDisasterAid", [/\bFEMA\b|\bfederal\s+emergency\s+management\b/, /\bdisaster\s+(?:assistance|aid|number)\b/i, /\bhousing\s+assistance\b|\bindividual\s+assistance\b/i]],
    ["Code enforcement", "openCodeEnforcement", [/\bcode\s+enforcement\b/i, /\bnotice\s+of\s+violation\b/i, /\b(?:municipal|building|housing|property\s+maintenance)\s+code\b|\bordinance\b/i, /\bre-?inspection\b/i]],
    ["HOA dispute", "openHoaDispute", [/\bhomeowners?['’]?\s+association\b|\bHOA\b|\bcondominium\s+association\b/, /\bcovenants?\b|\bCC&Rs?\b|\bdeclaration\b/i, /\barchitectural\b|\bassessment\b/i]],
    ["School discipline", "openSchoolDiscipline", [/\bschool\s+district\b|\bprincipal\b|\bschool\b/i, /\bsuspen(?:sion|ded)\b|\bexpul(?:sion|led)\b/i, /\bstudent\b|\bparent\s+or\s+guardian\b/i]],
    ["Disability appeal", "openDisabilityAppeal", [/\bsocial\s+security\s+administration\b|\bSSA\b/, /\bSSI\b|\bSSDI\b|\bdisability\s+(?:benefits|insurance)\b/i, /\breconsideration\b/i]],
    ["Benefits hearing", "openBenefitsHearing", [/\bSNAP\b|\bfood\s+(?:stamps|assistance)\b/i, /\bmedicaid\b|\bTANF\b|\bcash\s+assistance\b|\bchild\s+care\s+assistance\b/i, /\bfair\s+hearing\b/i, /\bhousehold\b|\bcaseworker\b|\bcase\s+number\b/i]],
    ["Health appeal", "openHealthAppeal", [/\badverse\s+benefit\s+determination\b|\bprior\s+authorization\b/i, /\bhealth\s+(?:plan|insurance)\b|\bmember\s+id\b/i, /\bclaim\s+(?:was\s+)?denied\b|\bnot\s+medically\s+necessary\b/i]]
  ];

  const lineAt = (text, m) => text.slice(text.lastIndexOf("\n", m.index) + 1, (text.indexOf("\n", m.index + m[0].length) + 1 || text.length + 1) - 1);

  /** pages [{ text, cite }] → { fields, quotes } */
  function readText(pages) {
    const out = { fields: {}, quotes: {} };
    arr(pages).forEach((p, i) => {
      const text = str(p.text), cite = p.cite || `Pg ${i + 1}`;
      for (const [k, re, take] of FIELDS) {
        if (out.fields[k] != null && out.fields[k] !== "") continue;
        const m = text.match(re); if (!m) continue;
        const v = take(m); if (v == null || v === "" || (typeof v === "number" && Number.isNaN(v)) || (k === "within" && !v.days)) continue;
        out.fields[k] = v;
        const line = lineAt(text, m);
        out.quotes[k] = { quote: one(line.length > 240 ? m[0] : line, 240), cite };
      }
    });
    if (!out.fields.date) { // the first date near the top
      const p = arr(pages)[0]; const m = p && str(p.text).slice(0, 600).match(new RegExp(DATE));
      if (m && isoDate(m[1])) { out.fields.date = isoDate(m[1]); out.quotes.date = { quote: one(lineAt(str(p.text), m), 240), cite: p.cite || "Pg 1" }; }
    }
    if (!out.fields.from) { const p = arr(pages)[0]; const first = p && str(p.text).split("\n").map(l => l.trim()).find(l => l.length > 2 && !/^(date|re|to)\b/i.test(l) && !new RegExp(DATE).test(l)); if (first) { out.fields.from = one(first, 120); out.quotes.from = { quote: one(first, 240), cite: p.cite || "Pg 1" }; } }
    return out;
  }

  /** The deadline: a printed date, or "within N days" counted from the notice's date. { due, how, quote, cite } or null */
  function deadline(r) {
    const f = (r && r.fields) || {}, q = (r && r.quotes) || {};
    if (f.deadline) return { due: f.deadline, how: "printed", quote: (q.deadline || {}).quote || "", cite: (q.deadline || {}).cite || "" };
    if (f.within && f.within.days && f.date) {
      const due = addDays(f.date, f.within.days, f.within.business);
      return { due, how: `${f.within.days} ${f.within.business ? "business " : ""}days from the notice's date (${f.date})`, quote: (q.within || {}).quote || "", cite: (q.within || {}).cite || "" };
    }
    return null;
  }

  /** Which area the notice belongs in: [{ area, open, score, why }] best first */
  function areas(pages) {
    const text = arr(pages).map(p => str(p.text)).join("\n");
    return AREAS.map(([area, open, signs]) => ({ area, open, score: signs.filter(re => re.test(text)).length }))
      .filter(a => a.score >= 1).sort((a, b) => b.score - a.score);
  }

  const SCHEMA = { type: "json_schema", json_schema: { name: "notice", schema: { type: "object", properties: {
    from: { type: "string" }, date: { type: "string" }, decision: { type: "string" }, amount: { type: "string" }, deadline: { type: "string" },
    within_days: { type: "number" }, answer: { type: "string" },
    quotes: { type: "array", items: { type: "object", properties: { field: { type: "string" }, quote: { type: "string" }, page: { type: "number" } }, required: ["field", "quote"] } } },
    required: ["quotes"] } } };
  function messages(pages) {
    const body = arr(pages).map((p, i) => `[Page ${i + 1}]\n${str(p.text).slice(0, 6000)}`).join("\n\n").slice(0, 16000);
    return [{ role: "system", content: "Read this notice or decision letter. Give only what is printed on it: who sent it (from), the notice's date (date, YYYY-MM-DD), what was decided or asked in one sentence (decision), any amount owed or at issue (amount), a printed deadline date (deadline, YYYY-MM-DD) or, if it says 'within N days of the date of this notice', within_days = N, and how to answer (answer: appeal, request a hearing, pay, reply…). For each field you fill, add a quote: the exact words from the page and the page number. Leave out anything not on the page. Reply with JSON only." },
      { role: "user", content: body }];
  }
  /** The model's answer, keeping a field only if its quote is on the page */
  function fromModel(p, pages) {
    const out = { fields: {}, quotes: {} };
    if (!p || typeof p !== "object") return out;
    const quotes = arr(p.quotes);
    const vals = { from: one(p.from, 120), date: isoDate(p.date), decision: one(p.decision, 240), amount: cents(p.amount), deadline: isoDate(p.deadline),
      within: Number(p.within_days) > 0 ? { days: Math.round(Number(p.within_days)), business: false } : null, answer: one(p.answer, 60).toLowerCase() };
    for (const [k, v] of Object.entries(vals)) {
      if (v == null || v === "") continue;
      const q = quotes.find(x => x && (x.field === k || (k === "within" && x.field === "within_days")));
      if (!q) continue;
      const n = norm(q.quote); if (n.length < 4) continue;
      const i = [(q.page || 0) - 1, ...arr(pages).map((_, j) => j)].find(j => pages[j] && norm(pages[j].text).includes(n));
      if (i == null) continue;
      if (k === "amount" && !n.includes(String(Math.floor(v / 100)))) continue;
      if (k === "within" && !n.includes(String(v.days)) && !Object.entries(WORDS).some(([w, d]) => d === v.days && n.includes(w))) continue;
      out.fields[k] = v; out.quotes[k] = { quote: one(q.quote, 240), cite: pages[i].cite || "" };
    }
    return out;
  }
  function merge(text, model) {
    const out = { fields: { ...text.fields }, quotes: { ...text.quotes } };
    for (const k of Object.keys((model && model.fields) || {})) if (out.fields[k] == null || out.fields[k] === "") { out.fields[k] = model.fields[k]; out.quotes[k] = model.quotes[k]; }
    return out;
  }

  const LABELS = { from: "From", date: "Notice dated", decision: "What it says", amount: "Amount", deadline: "Deadline printed", within: "Time to answer", answer: "How to answer" };
  function show(k, v) {
    if (k === "amount") return money(v);
    if (k === "within") return v && v.days ? `within ${v.days} ${v.business ? "business " : ""}days of the notice's date` : "";
    return str(v);
  }

  const list = caseData => (caseData && Array.isArray(caseData.notices) ? caseData.notices : []);
  /** Keeps a read notice: { notice } */
  function add(caseData, r, { exhibitUid = "", cite = "", readBy = "text", area = "", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    if (!caseData.notices) caseData.notices = [];
    const have = caseData.notices.find(n => exhibitUid && n.exhibitUid === exhibitUid);
    const d = deadline(r);
    const n = have || { id: `N${caseData.notices.reduce((m, x) => Math.max(m, Number(str(x.id).slice(1)) || 0), 0) + 1}` };
    Object.assign(n, { exhibitUid, cite, readBy, readOn: today, fields: { ...r.fields }, quotes: { ...r.quotes }, area: area || n.area || "", due: d ? d.due : "", dueHow: d ? d.how : "", done: !!n.done });
    if (!have) caseData.notices.push(n);
    return { notice: n, added: !have };
  }
  function setDone(caseData, id, done = true) { const n = list(caseData).find(x => x.id === id); if (!n) return { error: `No notice ${id}.` }; n.done = !!done; return { notice: n }; }
  function remove(caseData, id) { const i = list(caseData).findIndex(x => x.id === id); if (i < 0) return { error: `No notice ${id}.` }; return { notice: caseData.notices.splice(i, 1)[0] }; }

  /** Calendar entries: one per notice with a deadline, the notice's words as the source */
  function deadlineEntries(caseData) {
    return list(caseData).filter(n => n.due).map(n => {
      const q = (n.fields.deadline ? n.quotes.deadline : n.quotes.within) || {};
      const what = n.fields.answer ? `${n.fields.answer[0].toUpperCase()}${n.fields.answer.slice(1)}` : "Answer";
      return { id: `nt-${n.id}`, type: "notice", kind: "notice", title: `${what}: notice from ${n.fields.from || n.cite}${n.fields.date ? ` dated ${n.fields.date}` : ""}`,
        due: n.due, rule: `${n.fields.deadline ? "Printed on the notice" : `Counted ${n.dueHow}`}: “${q.quote || ""}” (${q.cite || n.cite}). Check the notice for how it counts days and whether it's the date to mail or to arrive.`,
        servedOn: n.fields.date || "", method: "", count: 1, steps: [], done: !!n.done };
    });
  }
  const looksLike = text => /\b(notice|decision|determination|this\s+letter)\b/i.test(str(text)) && /\b(appeal|hearing|reconsideration|deadline|within\s+\d+\s+days|no\s+later\s+than|violation|denied|you\s+owe)\b/i.test(str(text));
  const summary = caseData => list(caseData).map(n => ({ id: n.id, from: n.fields.from || "", date: n.fields.date || "", decision: n.fields.decision || "", amount: n.fields.amount != null ? money(n.fields.amount) : "", due: n.due, area: n.area, cite: n.cite, done: n.done }));

  return { readText, deadline, areas, AREAS, SCHEMA, messages, fromModel, merge, LABELS, show, list, add, setDone, remove, deadlineEntries, looksLike, summary, isoDate, addDays, money };
});
