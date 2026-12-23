// Credit reports read (#1201): a credit report exhibit (Equifax, Experian or TransUnion, any of their layouts) read
// into its accounts (creditor, last 4 of the account number, type, opened, balance, status, payment-history marks,
// collections) and inquiries, each with the page's words and page. Accounts are matched across reports from different
// bureaus to show where they disagree, and one can be added as an item to dispute (credit-dispute.js) with its quote.
// Account and Social Security numbers are kept as their last 4 digits only, in fields and quotes.
//
//   caseData.creditReports = [{ id: "CR1", bureau, reportDate, exhibitUid, cite, readBy, readOn,
//     accounts: [{ id: "A1", creditor, last4, type, opened, balance (cents or null), status, history, lates,
//                  collection, quote, cite, quotes: { balance, status, opened, history } }],
//     inquiries: [{ name, date, quote, cite }] }]
// Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CreditReport = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const str = v => (v == null ? "" : String(v));
  const one = (v, max = 200) => str(v).replace(/\s+/g, " ").trim().slice(0, max);
  const arr = v => (Array.isArray(v) ? v : []);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const BUREAUS = { equifax: "Equifax", experian: "Experian", transunion: "TransUnion" };

  /** Full account numbers and SSNs become their last 4 */
  function redact(t) {
    return str(t)
      .replace(/\b\d{3}-\d{2}-(\d{4})\b/g, "XXX-XX-$1")
      .replace(/(?<![\w])((?:[0-9Xx*•]{1,}[ -]?){2,}[0-9Xx*•]*\d{4})(?!\d)/g, m => { const d = m.replace(/\D/g, ""); return d.length >= 6 || /[Xx*•]/.test(m) ? `…${d.slice(-4)}` : m; });
  }
  const cents = v => { const m = str(v).replace(/[,$\s]/g, "").match(/^-?\d+(?:\.\d{1,2})?$/); return m ? Math.round(Number(m[0]) * 100) : null; };
  const money = c => (c == null ? "" : `$${(Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`);
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  /** "03/2018", "3/15/2018", "Mar 2018", "2018-03-15" → "2018-03" or "2018-03-15" */
  function isoDate(v) {
    const s = one(v);
    let m = s.match(/\b(\d{4})-(\d{2})(?:-(\d{2}))?\b/); if (m) return m[3] ? `${m[1]}-${m[2]}-${m[3]}` : `${m[1]}-${m[2]}`;
    m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/); if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; }
    m = s.match(/\b(\d{1,2})\/(\d{4})\b/); if (m) return `${m[2]}-${m[1].padStart(2, "0")}`;
    m = s.match(/\b([A-Za-z]{3})[a-z]*\.?\s+(\d{4})\b/); if (m && MONTHS[m[1].toLowerCase()]) return `${m[2]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, "0")}`;
    return "";
  }

  function bureauOf(text) {
    const t = str(text), n = k => (t.match(new RegExp(k, "gi")) || []).length;
    const counts = { equifax: n("equifax"), experian: n("experian"), transunion: n("trans\\s?union") };
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    return best[1] ? best[0] : "";
  }

  // Labels that start a field, so a value stops at the next one on the same line
  const LABELS = ["account\\s*(?:number|#|no\\.?)", "account\\s+type", "type", "date\\s+opened", "opened", "(?:reported\\s+|current\\s+)?balance", "high\\s+(?:balance|credit)", "credit\\s+limit",
    "pay(?:ment)?\\s+status", "account\\s+status", "status", "payment\\s+history", "date\\s+reported", "last\\s+reported", "responsibility", "terms", "monthly\\s+payment", "past\\s+due", "original\\s+creditor", "date\\s+closed"];
  const NEXT = new RegExp(`\\s+(?:${LABELS.join("|")})\\s*:`, "i");
  const field = (line, label) => { const m = line.match(new RegExp(`(?:^|\\b)(?:${label})\\s*:?\\s+(.+)$`, "i")); if (!m) return ""; return one(m[1].split(NEXT)[0], 120); };
  const START = /\baccount\s*(?:number|#|no\.?)\s*:?\s*\S|#\s*[0-9Xx*•…]{4,}/i;
  const SECTION = /^\s*(?:regarding\s+)?(?:hard\s+|soft\s+)?(?:inquiries|credit\s+inquiries|requests?\s+for\s+your\s+credit\s+history|public\s+records?|personal\s+information|consumer\s+statements?|summary)\b/i;
  const INQUIRY_HEAD = /^\s*(?:regarding\s+)?(?:hard\s+)?(?:inquiries|credit\s+inquiries|requests?\s+for\s+your\s+credit\s+history)\b/i;
  const COLL_HEAD = /^\s*collections?(?:\s+accounts?)?\s*$/i;
  const LATE = /^(30|60|90|120|150|180|CO|C\/O)$/i;
  const isLabelLine = l => new RegExp(`^\\s*(?:${LABELS.join("|")})\\s*:`, "i").test(l);

  /** Reads the report's text: pages [{ text, cite }] → { bureau, reportDate, accounts, inquiries } */
  function readText(pages) {
    const lines = [];
    arr(pages).forEach((p, pi) => str(p.text).split(/\r?\n/).forEach(t => { if (t.trim()) lines.push({ t: redact(t).trim(), cite: p.cite || `Pg ${pi + 1}` }); }));
    const all = lines.map(l => l.t).join("\n");
    const out = { bureau: bureauOf(all), reportDate: "", accounts: [], inquiries: [] };
    const rd = all.match(/(?:report[ \t]+date|date[ \t]+of[ \t]+(?:this[ \t]+)?report|report[ \t]+(?:generated|prepared)(?:[ \t]+on)?)[ \t]*:?[ \t]*([A-Za-z0-9,\/ -]{6,20})/i);
    if (rd) out.reportDate = isoDate(rd[1]);
    let mode = "accounts", inColl = false, cur = null;
    const close = () => { if (cur) { finish(cur); out.accounts.push(cur.acct); } cur = null; };
    for (let i = 0; i < lines.length; i++) {
      const { t, cite } = lines[i];
      if (INQUIRY_HEAD.test(t)) { close(); mode = "inquiries"; continue; }
      if (COLL_HEAD.test(t)) { close(); mode = "accounts"; inColl = true; continue; }
      if (SECTION.test(t) && t.length < 60) { close(); mode = "other"; continue; }
      if (/^\s*(?:accounts?|credit\s+accounts?|revolving|installment|mortgage|open\s+accounts?|closed\s+accounts?|adverse\s+accounts?|accounts?\s+in\s+good\s+standing)\s*$/i.test(t)) { close(); mode = "accounts"; inColl = false; continue; }
      if (mode === "inquiries") {
        const d = t.match(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{4}\b/);
        const name = one(t.replace(d ? d[0] : "", "").replace(/\b(?:inquiry\s+date|date|requested\s+on|permissible\s+purpose)\s*:?/gi, " ").replace(/[|:]+/g, " "), 100);
        if (d && /[A-Za-z]{3}/.test(name)) out.inquiries.push({ name, date: isoDate(d[0]), quote: one(t, 200), cite });
        continue;
      }
      if (mode !== "accounts") continue;
      if (START.test(t)) {
        // A new account: the creditor is before "#" on this line, or the line before (not a field label)
        close();
        let creditor = "";
        const before = t.split(/\s*(?:account\s*(?:number|#|no\.?)\s*:?|#)\s*/i)[0];
        if (before && /[A-Za-z]{2}/.test(before) && !isLabelLine(t)) creditor = before;
        else if (i > 0 && !isLabelLine(lines[i - 1].t) && !START.test(lines[i - 1].t) && /[A-Za-z]{2}/.test(lines[i - 1].t) && !SECTION.test(lines[i - 1].t)) creditor = lines[i - 1].t;
        const num = (t.match(/(?:account\s*(?:number|#|no\.?)\s*:?\s*|#\s*)([0-9Xx*•…][0-9Xx*•… -]*)/i) || [])[1] || "";
        const last4 = (num.replace(/\D/g, "").match(/\d{4}$/) || [""])[0];
        const quoteLines = creditor && creditor !== before ? [lines[i - 1].t, t] : [t];
        cur = { lines: [t], acct: { creditor: one(creditor.split(NEXT)[0], 120), last4, type: "", opened: "", balance: null, status: "", history: "", lates: 0, collection: inColl, quote: one(quoteLines.join(" · "), 240), cite: creditor && creditor !== before ? lines[i - 1].cite : cite, quotes: {} } };
        continue;
      }
      if (cur) cur.lines.push(t);
    }
    close();
    out.accounts = out.accounts.filter(a => a.creditor);
    return out;
  }
  function finish(cur) {
    const a = cur.acct;
    for (let j = 0; j < cur.lines.length; j++) {
      const l = cur.lines[j];
      const take = (k, label, fn = v => v) => { if (a.quotes[k]) return; const v = field(l, label); if (v) { const val = fn(v); if (val !== "" && val != null) { a[k] = val; a.quotes[k] = one(l, 200); } } };
      take("type", "account\\s+type|(?<!\\w)type");
      take("opened", "date\\s+opened|(?<!date\\s)opened", isoDate);
      take("balance", "reported\\s+balance|current\\s+balance|(?<!high\\s|\\w)balance", v => cents((v.match(/\$?\s*-?[\d,]+(?:\.\d{2})?/) || [""])[0]));
      take("status", "pay(?:ment)?\\s+status|account\\s+status|(?<!\\w)status");
      if (!a.quotes.history && /payment\s+history/i.test(l)) {
        const rest = field(l, "payment\\s+history") || (cur.lines[j + 1] && !isLabelLine(cur.lines[j + 1]) ? cur.lines[j + 1] : "");
        if (rest) { a.history = one(rest, 200); a.quotes.history = one(field(l, "payment\\s+history") ? l : `${l} ${rest}`, 240); }
      }
    }
    if (a.history) a.lates = a.history.split(/[\s,|]+/).filter(x => LATE.test(x)).length;
    if (/collection/i.test(`${a.type} ${a.status}`)) a.collection = true;
    if (!a.status && /\bcharge[d\s-]*off\b/i.test(cur.lines.join(" "))) a.status = "Charged off";
  }

  const SCHEMA = { type: "json_schema", json_schema: { name: "credit_report", strict: true, schema: { type: "object", additionalProperties: false, required: ["bureau", "report_date", "accounts", "inquiries"], properties: {
    bureau: { type: "string", enum: [...Object.keys(BUREAUS), "unknown"] }, report_date: { type: "string" },
    accounts: { type: "array", items: { type: "object", additionalProperties: false, required: ["creditor", "last4", "type", "opened", "balance", "status", "payment_history", "late_marks", "collection", "quote", "page"], properties: {
      creditor: { type: "string" }, last4: { type: "string" }, type: { type: "string" }, opened: { type: "string" }, balance: { type: "string" }, status: { type: "string" },
      payment_history: { type: "string" }, late_marks: { type: "integer" }, collection: { type: "boolean" }, quote: { type: "string" }, page: { type: "integer" } } } },
    inquiries: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "date", "quote", "page"], properties: { name: { type: "string" }, date: { type: "string" }, quote: { type: "string" }, page: { type: "integer" } } } } } } } };
  function messages(pages) {
    const text = arr(pages).map((p, i) => `--- Page ${i + 1} ---\n${redact(p.text)}`).join("\n").slice(0, 24000);
    return [{ role: "system", content: "You read a consumer credit report (Equifax, Experian or TransUnion) from its text. Say which bureau and the report date. List every account (including collections): the creditor's name as printed, the last 4 digits of the account number, the account type, the date opened, the balance, the status as printed, the payment history marks as printed, how many late marks (30, 60, 90, 120, 150, 180 days or charge-off) it shows, whether it is a collection, the exact words from the page that name the account (copy them; keep them short) and the page number. List the inquiries with the name, date, words and page. Never copy a full account number or Social Security number. Reply with JSON only." },
      { role: "user", content: text }];
  }
  const norm = t => str(t).toLowerCase().replace(/[^a-z0-9]/g, "");
  const pageOf = (pages, quote, page) => { const q = norm(redact(quote)); if (q.length < 4) return -1; const i = (page || 0) - 1; if (pages[i] && norm(redact(pages[i].text)).includes(q)) return i; return pages.findIndex(p => norm(redact(p.text)).includes(q)); };
  /** The model's reading, keeping only accounts and inquiries whose quote is on the page */
  function fromModel(parsed, pages) {
    const p = parsed && typeof parsed === "object" ? parsed : {};
    const out = { bureau: BUREAUS[p.bureau] ? p.bureau : "", reportDate: isoDate(p.report_date), accounts: [], inquiries: [] };
    for (const a of arr(p.accounts)) {
      const i = pageOf(pages, a.quote, a.page);
      if (i < 0 || !one(a.creditor)) continue;
      out.accounts.push({ creditor: one(a.creditor, 120), last4: (str(a.last4).replace(/\D/g, "").match(/\d{4}$/) || [""])[0], type: one(a.type, 80), opened: isoDate(a.opened), balance: cents((str(a.balance).match(/-?[\d,]+(?:\.\d{2})?/) || [""])[0]),
        status: one(a.status, 120), history: one(redact(a.payment_history), 200), lates: Math.max(0, Math.min(99, Number(a.late_marks) || 0)), collection: !!a.collection || /collection/i.test(`${a.type} ${a.status}`), quote: one(redact(a.quote), 240), cite: pages[i].cite || "", quotes: {} });
    }
    for (const q of arr(p.inquiries)) {
      const i = pageOf(pages, q.quote, q.page);
      if (i >= 0 && one(q.name)) out.inquiries.push({ name: one(q.name, 100), date: isoDate(q.date), quote: one(redact(q.quote), 200), cite: pages[i].cite || "" });
    }
    return out;
  }

  const list = caseData => arr(caseData && caseData.creditReports);
  const nextId = (xs, p) => `${p}${xs.reduce((m, x) => Math.max(m, Number(String(x.id).slice(p.length)) || 0), 0) + 1}`;
  /** Saves a reading; reading the same exhibit again replaces it */
  function add(caseData, got, { exhibitUid = "", cite = "", readBy = "text", today = todayIso() } = {}) {
    if (!got || !arr(got.accounts).length && !arr(got.inquiries).length) return { error: "No accounts or inquiries found in it. Is it a credit report with readable text?" };
    if (!Array.isArray(caseData.creditReports)) caseData.creditReports = [];
    const xs = caseData.creditReports, old = exhibitUid ? xs.findIndex(r => r.exhibitUid === exhibitUid) : -1;
    const report = { id: old >= 0 ? xs[old].id : nextId(xs, "CR"), bureau: BUREAUS[got.bureau] ? got.bureau : "", reportDate: str(got.reportDate), exhibitUid, cite, readBy, readOn: today,
      accounts: arr(got.accounts).map((a, i) => ({ ...a, id: `A${i + 1}`, quotes: a.quotes || {} })), inquiries: arr(got.inquiries) };
    if (old >= 0) xs[old] = report; else xs.push(report);
    return { report };
  }
  function setBureau(caseData, id, bureau) {
    const r = list(caseData).find(x => x.id === id);
    if (!r) return { error: "No such report." };
    if (bureau && !BUREAUS[bureau]) return { error: "Bureau is equifax, experian or transunion." };
    r.bureau = bureau || ""; return { report: r };
  }
  function remove(caseData, id) { const n = list(caseData).length; caseData.creditReports = list(caseData).filter(r => r.id !== id); return caseData.creditReports.length < n; }

  // Status in broad terms, so "Pays as agreed" and "Current; paid or paying as agreed" compare equal
  function statusKind(s) {
    const t = str(s).toLowerCase();
    if (/charge[d\s-]*off/.test(t)) return "charged off";
    if (/collection/.test(t)) return "collection";
    if (/\b(30|60|90|120|150|180)\b.*\blate|\blate\b|delinquen|past\s+due/.test(t) && !/never\s+late|not\s+late/.test(t)) return "late";
    if (/paid|closed|transferred|settled/.test(t) && !/paying/.test(t)) return "paid or closed";
    if (/current|as\s+agreed|never\s+late|open|pays/.test(t)) return "current";
    return t ? "other" : "";
  }
  const word = c => norm(str(c).replace(/\b(bank|usa|na|n\.a\.|inc|llc|corp|co|the|of|financial|services?|card|credit)\b/gi, " ").split(/\s+/).filter(Boolean)[0] || c);
  /** The same account across bureaus: same last 4 and the creditor's main word, or no last 4 and the same name and opened month */
  function sameAccount(a, b) {
    const w = word(a.creditor), v = word(b.creditor);
    if (!w || !v || !(w.startsWith(v) || v.startsWith(w))) return false;
    if (a.last4 && b.last4) return a.last4 === b.last4;
    return !!a.opened && a.opened.slice(0, 7) === str(b.opened).slice(0, 7);
  }
  /** Accounts matched across reports from different bureaus, with where they disagree, and accounts on only one */
  function compare(caseData) {
    const reports = list(caseData).filter(r => r.bureau);
    const groups = [];
    for (const r of reports) for (const a of r.accounts) {
      const g = groups.find(g => !g.rows.some(x => x.bureau === r.bureau) && g.rows.some(x => sameAccount(x.account, a)));
      const row = { bureau: r.bureau, reportId: r.id, account: a };
      if (g) g.rows.push(row); else groups.push({ rows: [row] });
    }
    const bureaus = [...new Set(reports.map(r => r.bureau))];
    return groups.map(g => {
      const diffs = [], rows = g.rows, by = f => rows.map(x => `${BUREAUS[x.bureau]}: ${f(x.account) || "not shown"}`).join("; ");
      const differ = f => new Set(rows.map(x => f(x.account))).size > 1;
      if (rows.length > 1) {
        const bal = rows.map(x => x.account.balance).filter(x => x != null);
        if (bal.length > 1 && Math.max(...bal) - Math.min(...bal) > 100) diffs.push({ field: "balance", problem: "wrongBalance", text: `Balance differs: ${by(a => money(a.balance))}` });
        if (rows.every(x => x.account.status) && differ(a => statusKind(a.status))) diffs.push({ field: "status", problem: "other", text: `Status differs: ${by(a => a.status)}` });
        if (rows.every(x => x.account.opened) && differ(a => a.opened.slice(0, 7))) diffs.push({ field: "opened", problem: "other", text: `Date opened differs: ${by(a => a.opened)}` });
        if (rows.some(x => x.account.history) && differ(a => a.lates)) diffs.push({ field: "history", problem: "wrongLate", text: `Late marks differ: ${by(a => (a.history ? `${a.lates} late` : ""))}` });
      }
      const missing = bureaus.length > 1 ? bureaus.filter(b => !rows.some(x => x.bureau === b)).map(b => BUREAUS[b]) : [];
      return { creditor: rows[0].account.creditor, last4: rows[0].account.last4, rows, diffs, missing };
    }).sort((a, b) => b.diffs.length - a.diffs.length || b.missing.length - a.missing.length || a.creditor.localeCompare(b.creditor));
  }
  /** A guess at what's wrong, for the dispute item's default */
  function guessProblem(account, diffs = []) {
    if (diffs.some(d => d.field === "history") || account.lates) return "wrongLate";
    if (diffs.some(d => d.field === "balance")) return "wrongBalance";
    return "other";
  }
  /** What an item to dispute carries from a read account: { furnisher, account, bureaus, problem, proof } */
  function disputeItem(caseData, reportId, accountId, { problem } = {}) {
    const r = list(caseData).find(x => x.id === reportId), a = r && r.accounts.find(x => x.id === accountId);
    if (!a) return { error: "No such account on that report." };
    const g = compare(caseData).find(g => g.rows.some(x => x.reportId === reportId && x.account.id === accountId));
    const diffs = g ? g.diffs : [];
    const quote = a.quotes && (a.quotes.balance || a.quotes.history || a.quotes.status) || a.quote;
    const where = `${r.bureau ? BUREAUS[r.bureau] : "Credit"} report${r.reportDate ? ` dated ${r.reportDate}` : ""}, ${a.cite || r.cite}`;
    const proof = [`${where}: "${quote}"`, ...diffs.map(d => `${d.text}.`)].join(" ").slice(0, 600);
    return { furnisher: a.creditor, account: a.last4 ? `ending ${a.last4}` : "", bureaus: r.bureau ? [r.bureau] : [], problem: problem || guessProblem(a, diffs), proof };
  }
  function summaryLine(caseData) {
    const rs = list(caseData);
    if (!rs.length) return "";
    const n = rs.reduce((s, r) => s + r.accounts.length, 0), d = compare(caseData).filter(g => g.diffs.length).length;
    return `${rs.length} report${rs.length === 1 ? "" : "s"} read, ${n} account${n === 1 ? "" : "s"}${d ? `, ${d} where bureaus disagree` : ""}`;
  }
  const looksLike = text => { const t = str(text).slice(0, 20000); return /credit\s+report|credit\s+file|consumer\s+disclosure/i.test(t) && !!bureauOf(t) && START.test(t); };

  return { BUREAUS, redact, isoDate, bureauOf, readText, SCHEMA, messages, fromModel, list, add, setBureau, remove, statusKind, sameAccount, compare, guessProblem, disputeItem, summaryLine, looksLike, money };
});
