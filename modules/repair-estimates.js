// Repair estimates (#1203): a body-shop, contractor or adjuster's estimate read from an exhibit into its lines
// (description, quantity, unit price, labor hours and rate, amount), the writer, date, subtotal, tax and grand total,
// each with the page's words. Checks that the lines add up to the printed total, compares two estimates line by line
// (missing from one, priced differently), and attaches one to the vehicle claim, contractor dispute, home or renters
// insurance claim or tenant repair problem it's for.
//
//   caseData.repairEstimates = [{ id: "RE1", writer, date, subtotal, tax, total (cents or null), totalQuote, totalCite,
//     lines: [{ id: "L1", desc, qty, unit, hours, rate, amount (cents), kind: "labor"|"part"|"other", quote, cite }],
//     exhibitUid, exhibitId, cite, readBy, readOn, attachedTo: { kind: "vehicle"|"contractor"|"property"|"tenant", ref } | null }]
// Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RepairEstimates = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const str = v => (v == null ? "" : String(v));
  const one = (v, max = 200) => str(v).replace(/\s+/g, " ").trim().slice(0, max);
  const arr = v => (Array.isArray(v) ? v : []);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const NODE = typeof module === "object" && module.exports;
  const mod = (file, name) => { try { return NODE ? require(`./${file}`) : self[name]; } catch { return null; } };
  const cents = v => { if (v == null || v === "") return null; const n = Number(str(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : null; };
  const money = c => (c == null ? "" : `${c < 0 ? "-" : ""}$${(Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function isoDate(v) {
    const s = one(v);
    let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/); if (m) return m[0];
    m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/); if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    m = s.match(/\b([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/); if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    return "";
  }
  // An amount on an estimate: "$1,234.50", "1,234.50", "425.00" (cents shown), or "$425"
  const MONEY = /\$\s?\d[\d,]*(?:\.\d{2})?|\b\d{1,3}(?:,\d{3})+\.\d{2}\b|\b\d+\.\d{2}\b/g;
  const SUMMARY = [["total", /^\s*(?:grand\s+total|total\s+(?:estimate|cost|amount|due|of\s+estimate)|net\s+cost\s+of\s+repairs?|estimate\s+total|total)\b/i], ["subtotal", /^\s*(?:sub\s*-?\s*total|total\s+before\s+tax)\b/i], ["tax", /^\s*(?:sales\s+)?tax\b/i]];
  const SKIP = /^\s*(?:deductible|less\s+deductible|customer\s+pay|insurance\s+pay|amount\s+paid|deposit|balance\s+due|payment|net\s+(?:customer|insurance)|page\s+\d)/i;
  const LABOR = /(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)\b\s*(?:@|at|x|×)\s*\$?\s*(\d+(?:\.\d{2})?)\s*(?:\/\s*hr|per\s+hour|\/hour)?/i;
  const kindOf = d => (/\blabou?r\b|\brefinish\b|\brefn\b|\bhours?\b|\bhrs?\b/i.test(d) ? "labor" : /\bparts?\b|\bassy\b|\bcover\b|\bshingles?\b|\bmaterials?\b|\brepl\b|\bpanel\b|\bbumper\b/i.test(d) ? "part" : "other");

  /** Reads the estimate's text: pages [{ text, cite }] → { writer, date, lines, subtotal, tax, total, totalQuote, totalCite } */
  function readText(pages) {
    const lines = [];
    arr(pages).forEach((p, pi) => str(p.text).split(/\r?\n/).forEach(t => { if (t.trim()) lines.push({ t: t.trim(), cite: p.cite || `Pg ${pi + 1}` }); }));
    const out = { writer: "", date: "", lines: [], subtotal: null, tax: null, total: null, totalQuote: "", totalCite: "" };
    for (const l of lines) {
      const m = l.t.match(/^(?:prepared\s+by|estimator|company|shop|contractor|from|written\s+by)\s*:\s*(.+)$/i);
      if (m && !out.writer) out.writer = one(m[1].split(/\s{2,}/)[0], 120);
      const d = l.t.match(/\b(?:estimate\s+date|date\s+of\s+estimate|date\s+written|written\s+on|date)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2}|[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4})/i);
      if (d && !out.date) out.date = isoDate(d[1]);
    }
    if (!out.writer) {
      const w = lines.slice(0, 6).find(l => /[A-Za-z]{3}/.test(l.t) && !/^(?:repair\s+|written\s+|preliminary\s+|final\s+)?(?:estimate|quote|proposal|invoice|work\s+order)\b/i.test(l.t) && !MONEY.test(l.t) && !/:\s*\S/.test(l.t));
      MONEY.lastIndex = 0;
      if (w) out.writer = one(w.t, 120);
    }
    for (const l of lines) {
      const t = l.t, amounts = t.match(MONEY) || [];
      if (!amounts.length || SKIP.test(t)) continue;
      const last = cents(amounts[amounts.length - 1]);
      const sum = SUMMARY.find(([, re]) => re.test(t));
      if (sum) {
        const k = sum[0];
        if (k === "total" && /\b(?:labou?r|parts?|paint|materials?)\b/i.test(t) && !/grand|estimate|net\s+cost/i.test(t)) { /* "Total labor" is a line */ }
        else { if (out[k] == null || k === "total") { out[k] = last; if (k === "total") { out.totalQuote = one(t, 200); out.totalCite = l.cite; } } continue; }
      }
      const desc = one(t.replace(LABOR, " ").replace(MONEY, " ").replace(/^\s*\d{1,3}[.)]?\s+(?=[A-Za-z*])/, "").replace(/\s+\d+(?:\.\d+)?\s*$/, "").replace(/\s{2,}/g, " "), 160);
      if (!/[A-Za-z]{3}/.test(desc)) continue;
      const line = { desc, qty: null, unit: null, hours: null, rate: null, amount: last, kind: kindOf(desc), quote: one(t, 200), cite: l.cite };
      const lab = t.match(LABOR);
      if (lab) { line.hours = Number(lab[1]); line.rate = cents(lab[2]); line.kind = "labor"; }
      else if (amounts.length >= 2) {
        const unit = cents(amounts[amounts.length - 2]);
        const before = t.slice(0, t.indexOf(amounts[amounts.length - 2])).match(/(\d+(?:\.\d+)?)\s*(?:\(?[a-z]{1,4}\)?)?\s*$/i);
        const qty = before ? Number(before[1]) : null;
        if (unit && qty && Math.abs(qty * unit - last) <= 2) { line.qty = qty; line.unit = unit; }
      } else {
        // "Front Bumper Cover   1   $425.00": a count right before the only amount
        const q = t.slice(0, t.indexOf(amounts[0])).match(/\s(\d{1,3})\s*$/);
        if (q && Number(q[1]) > 0) { line.qty = Number(q[1]); line.unit = Math.round(last / line.qty); }
      }
      out.lines.push(line);
    }
    return out;
  }

  const SCHEMA = { type: "json_schema", json_schema: { name: "repair_estimate", strict: true, schema: { type: "object", additionalProperties: false, required: ["writer", "date", "lines", "subtotal", "tax", "total", "total_quote", "total_page"], properties: {
    writer: { type: "string" }, date: { type: "string" }, subtotal: { type: "string" }, tax: { type: "string" }, total: { type: "string" }, total_quote: { type: "string" }, total_page: { type: "integer" },
    lines: { type: "array", items: { type: "object", additionalProperties: false, required: ["description", "quantity", "unit_price", "hours", "rate", "amount", "quote", "page"], properties: {
      description: { type: "string" }, quantity: { type: "string" }, unit_price: { type: "string" }, hours: { type: "string" }, rate: { type: "string" }, amount: { type: "string" }, quote: { type: "string" }, page: { type: "integer" } } } } } } } };
  function messages(pages) {
    const text = arr(pages).map((p, i) => `--- Page ${i + 1} ---\n${str(p.text)}`).join("\n").slice(0, 20000);
    return [{ role: "system", content: "You read a repair estimate (auto body shop, contractor, insurance adjuster) from its text. Give who wrote it (the shop or company), its date, and every priced line: the description, quantity, unit price, labor hours and rate if shown, the line's amount, the exact words from the page that show the line (copy them; keep them short) and the page number. Give the subtotal, tax and grand total as printed, and the words that show the total. Leave out deductibles and payments. Use empty strings for anything not printed. Reply with JSON only." },
      { role: "user", content: text }];
  }
  const norm = t => str(t).toLowerCase().replace(/[^a-z0-9]/g, "");
  const pageOf = (pages, quote, page) => { const q = norm(quote); if (q.length < 4) return -1; const i = (page || 0) - 1; if (pages[i] && norm(pages[i].text).includes(q)) return i; return pages.findIndex(p => norm(p.text).includes(q)); };
  const shows = (quote, c) => c != null && norm(quote).includes(String(Math.floor(Math.abs(c) / 100)));
  /** The model's reading, keeping only lines whose words are on the page and show the amount */
  function fromModel(parsed, pages) {
    const p = parsed && typeof parsed === "object" ? parsed : {};
    const out = { writer: one(p.writer, 120), date: isoDate(p.date), lines: [], subtotal: cents(p.subtotal), tax: cents(p.tax), total: null, totalQuote: "", totalCite: "" };
    const ti = pageOf(pages, p.total_quote, p.total_page), total = cents(p.total);
    if (ti >= 0 && shows(p.total_quote, total)) { out.total = total; out.totalQuote = one(p.total_quote, 200); out.totalCite = pages[ti].cite || ""; }
    for (const x of arr(p.lines)) {
      const i = pageOf(pages, x.quote, x.page), amount = cents(x.amount);
      if (i < 0 || amount == null || !shows(x.quote, amount) || !one(x.description)) continue;
      const hours = Number(x.hours) || null;
      out.lines.push({ desc: one(x.description, 160), qty: Number(x.quantity) || null, unit: cents(x.unit_price), hours, rate: cents(x.rate), amount, kind: hours ? "labor" : kindOf(x.description), quote: one(x.quote, 200), cite: pages[i].cite || "" });
    }
    return out;
  }

  /** Do the lines add up? { linesSum, subtotal, tax, total, ok, problems: [] } */
  function check(est) {
    const linesSum = arr(est.lines).reduce((s, l) => s + (l.amount || 0), 0), problems = [];
    const near = (a, b) => Math.abs(a - b) <= 100;
    if (est.subtotal != null && !near(linesSum, est.subtotal)) problems.push(`The lines add up to ${money(linesSum)}, but the subtotal printed is ${money(est.subtotal)} (${money(est.subtotal - linesSum)} ${est.subtotal > linesSum ? "not in any line read" : "less than the lines"}).`);
    if (est.total != null) {
      const base = est.subtotal != null ? est.subtotal : linesSum, expect = base + (est.tax || 0);
      if (!near(expect, est.total)) problems.push(`${est.subtotal != null ? "The subtotal" : "The lines"} ${est.tax ? "plus tax " : ""}come${est.subtotal != null ? "s" : ""} to ${money(expect)}, but the total printed is ${money(est.total)} (a difference of ${money(est.total - expect)}).`);
    } else problems.push("No grand total was found on it.");
    for (const l of arr(est.lines)) {
      if (l.qty && l.unit && !near(Math.round(l.qty * l.unit), l.amount)) problems.push(`"${l.desc}": ${l.qty} × ${money(l.unit)} is ${money(Math.round(l.qty * l.unit))}, not ${money(l.amount)}.`);
      if (l.hours && l.rate && !near(Math.round(l.hours * l.rate), l.amount)) problems.push(`"${l.desc}": ${l.hours} hours × ${money(l.rate)} is ${money(Math.round(l.hours * l.rate))}, not ${money(l.amount)}.`);
    }
    return { linesSum, subtotal: est.subtotal, tax: est.tax, total: est.total, ok: !problems.length, problems };
  }

  // Lines match when their words mostly overlap ("Front bumper cover" and "Bumper cover, front")
  const STOP = new Set(["and", "the", "with", "for", "new", "lt", "rt", "assy", "repl", "r&i", "ri", "refn", "rpr", "oem", "each", "ea", "sq", "lf", "sf"]);
  const words = d => new Set(str(d).toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)).map(w => w.replace(/s$/, "")));
  const likeness = (a, b) => { const A = words(a), B = words(b); if (!A.size || !B.size) return 0; let n = 0; A.forEach(w => { if (B.has(w)) n++; }); return n / Math.min(A.size, B.size); };
  /** Two estimates line by line: { matched: [{ a, b, diff }], onlyA, onlyB, totalDiff } */
  function compare(a, b) {
    const used = new Set(), matched = [], onlyA = [];
    for (const la of arr(a.lines)) {
      let best = -1, score = 0;
      arr(b.lines).forEach((lb, j) => { if (used.has(j)) return; const s = likeness(la.desc, lb.desc); if (s > score) { score = s; best = j; } });
      if (best >= 0 && score >= 0.5) { used.add(best); const lb = b.lines[best]; matched.push({ a: la, b: lb, diff: (lb.amount || 0) - (la.amount || 0) }); }
      else onlyA.push(la);
    }
    const onlyB = arr(b.lines).filter((_, j) => !used.has(j));
    const ta = a.total != null ? a.total : check(a).linesSum, tb = b.total != null ? b.total : check(b).linesSum;
    return { matched, priced: matched.filter(m => Math.abs(m.diff) > 100), onlyA, onlyB, totalA: ta, totalB: tb, totalDiff: tb - ta };
  }

  const list = caseData => arr(caseData && caseData.repairEstimates);
  const get = (caseData, id) => list(caseData).find(x => x.id === id) || null;
  const nextId = (xs, p) => `${p}${xs.reduce((m, x) => Math.max(m, Number(String(x.id).slice(p.length)) || 0), 0) + 1}`;
  /** Saves a reading; reading the same exhibit again replaces it (keeping where it's attached) */
  function add(caseData, got, { exhibitUid = "", exhibitId = "", cite = "", readBy = "text", today = todayIso() } = {}) {
    if (!got || (!arr(got.lines).length && got.total == null)) return { error: "No priced lines or total found. Is it an estimate with readable text?" };
    if (!Array.isArray(caseData.repairEstimates)) caseData.repairEstimates = [];
    const xs = caseData.repairEstimates, old = exhibitUid ? xs.findIndex(x => x.exhibitUid === exhibitUid) : -1;
    const est = { id: old >= 0 ? xs[old].id : nextId(xs, "RE"), writer: one(got.writer, 120), date: str(got.date), subtotal: got.subtotal ?? null, tax: got.tax ?? null, total: got.total ?? null, totalQuote: str(got.totalQuote), totalCite: str(got.totalCite),
      lines: arr(got.lines).map((l, i) => ({ ...l, id: `L${i + 1}` })), exhibitUid, exhibitId, cite, readBy, readOn: today, attachedTo: old >= 0 ? xs[old].attachedTo || null : null };
    if (old >= 0) xs[old] = est; else xs.push(est);
    return { estimate: est };
  }
  function setField(caseData, id, k, v) {
    const e = get(caseData, id); if (!e) return { error: "No such estimate." };
    if (k === "writer") e.writer = one(v, 120);
    else if (k === "date") { const d = isoDate(v); if (v && !d) return { error: "date is a date, like 2026-10-02." }; e.date = d; }
    else if (["subtotal", "tax", "total"].includes(k)) e[k] = cents(v);
    else return { error: `Can't set ${k}.` };
    return { estimate: e };
  }
  function setLine(caseData, id, lineId, fields = {}) {
    const e = get(caseData, id); if (!e) return { error: "No such estimate." };
    if (lineId === "new") { const l = { id: nextId(e.lines, "L"), desc: one(fields.desc, 160) || "Line", qty: null, unit: null, hours: null, rate: null, amount: cents(fields.amount) || 0, kind: kindOf(fields.desc), quote: "", cite: "" }; e.lines.push(l); return { line: l }; }
    const l = e.lines.find(x => x.id === lineId); if (!l) return { error: "No such line." };
    if (fields.remove) { e.lines = e.lines.filter(x => x !== l); return { removed: true }; }
    if ("desc" in fields) l.desc = one(fields.desc, 160);
    if ("amount" in fields) l.amount = cents(fields.amount) || 0;
    return { line: l };
  }
  function remove(caseData, id) { const n = list(caseData).length; caseData.repairEstimates = list(caseData).filter(x => x.id !== id); return caseData.repairEstimates.length < n; }

  // Where an estimate can be attached: the case's vehicle repair visits, contractor defects, insurance claim, tenant problems
  function targets(caseData) {
    const out = [];
    const V = mod("vehicle-claim", "VehicleClaim"), C = mod("contractor-dispute", "ContractorDispute"), P = mod("property-claim", "PropertyClaim"), T = mod("tenant-repairs", "TenantRepairs");
    if (V && caseData.vehicleClaim) { out.push({ kind: "vehicle", ref: "", label: "Vehicle claim" }); V.read(caseData).visits.forEach(v => out.push({ kind: "vehicle", ref: v.id, label: `Vehicle repair visit ${v.inOn}: ${one(v.problem, 60)}` })); }
    if (C && caseData.contractorDispute) { arr(C.read(caseData).defects).forEach(d => out.push({ kind: "contractor", ref: d.id, label: `Contractor defect: ${one(d.what || d.where, 60)}` })); out.push({ kind: "contractor", ref: "new", label: "Contractor dispute: a new defect from this estimate" }); }
    if (P && caseData.propertyClaim) out.push({ kind: "property", ref: "", label: "Home or renters insurance claim" });
    if (T && caseData.tenantRepairs) arr(T.read(caseData).problems).forEach(p => out.push({ kind: "tenant", ref: p.id, label: `Tenant repair: ${one([p.room, p.what].filter(Boolean).join(", "), 60)}` }));
    return out;
  }
  const TARGET_LABEL = { vehicle: "Vehicle claim", contractor: "Contractor dispute", property: "Home or renters insurance claim", tenant: "Tenant repairs" };
  /** Attaches an estimate where it's for; the target keeps the exhibit (and, for a contractor defect, the estimate's total) */
  function attach(caseData, id, kind, ref = "") {
    const e = get(caseData, id); if (!e) return { error: "No such estimate." };
    const t = targets(caseData).find(x => x.kind === kind && x.ref === str(ref));
    if (!t) return { error: `Nothing to attach it to: open ${TARGET_LABEL[kind] || "the claim"} first${kind === "vehicle" || kind === "tenant" ? " and add the visit or problem" : ""}.` };
    const amount = e.total != null ? e.total : check(e).linesSum;
    if (kind === "vehicle" && ref) {
      const v = caseData.vehicleClaim.visits.find(x => x.id === ref);
      v.exhibitIds = [...new Set([...arr(v.exhibitIds), e.exhibitId].filter(Boolean))];
    } else if (kind === "contractor") {
      const C = mod("contractor-dispute", "ContractorDispute");
      if (ref === "new") { const r = C.addDefect(caseData, { what: `Per ${e.writer || "estimate"}${e.date ? ` (${e.date})` : ""}`, estimate: amount / 100, exhibitIds: [e.exhibitId].filter(Boolean) }); if (r.error) return r; ref = r.defect.id; }
      else { const d = C.read(caseData).defects.find(x => x.id === ref); const r = C.updateDefect(caseData, ref, { estimate: amount / 100, exhibitIds: [...new Set([...arr(d.exhibitIds), e.exhibitId].filter(Boolean))] }); if (r.error) return r; }
    } else if (kind === "property") {
      if (e.exhibitUid) mod("property-claim", "PropertyClaim").attachDocs(caseData, [e.exhibitUid]);
    } else if (kind === "tenant") {
      const T = mod("tenant-repairs", "TenantRepairs"), p = T.read(caseData).problems.find(x => x.id === ref);
      const r = T.updateProblem(caseData, ref, { exhibitIds: [...new Set([...arr(p.exhibitIds), e.exhibitId].filter(Boolean))] }); if (r.error) return r;
    }
    e.attachedTo = { kind, ref: str(ref) };
    return { estimate: e, label: t.label.replace(/: a new defect from this estimate$/, "") };
  }
  function detach(caseData, id) { const e = get(caseData, id); if (!e) return { error: "No such estimate." }; e.attachedTo = null; return { estimate: e }; }
  /** Estimates attached to a target, for its panel */
  const forTarget = (caseData, kind, ref) => list(caseData).filter(e => e.attachedTo && e.attachedTo.kind === kind && (ref == null || e.attachedTo.ref === str(ref)));
  const attachedLabel = (caseData, e) => { if (!e.attachedTo) return ""; const t = targets(caseData).find(x => x.kind === e.attachedTo.kind && x.ref === e.attachedTo.ref); return t ? t.label : TARGET_LABEL[e.attachedTo.kind] || ""; };
  const looksLike = text => { const t = str(text).slice(0, 12000); return /\b(?:estimate|quote|proposal|repair\s+order|work\s+order)\b/i.test(t) && /\b(?:total|subtotal)\b/i.test(t) && (t.match(MONEY) || []).length >= 3 && !/\b(?:plaintiff|defendant|court)\b/i.test(t.slice(0, 2000)); };

  return { readText, SCHEMA, messages, fromModel, check, compare, list, get, add, setField, setLine, remove, targets, attach, detach, forTarget, attachedLabel, looksLike, money, cents, isoDate, TARGET_LABEL };
});
