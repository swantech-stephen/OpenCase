// Financial evidence (issue #278): payments, invoices and receipts read from bank statements, invoices and receipts
// (exhibit text, or a CSV export tied to the exhibit it came from). Builds the payment trail in date order, flags
// gaps and mismatches, and sends chosen lines to Damages, each with its exhibit citation. Pure logic shared by the
// browser and the tests; the screen is open-payments.js.
//
//   caseData.payments = { lines: [{ id, date, description, amount, kind, cite, source }] }
//   amount is in cents, positive; kind is "payment" (money paid out), "deposit", "invoice" or "receipt";
//   cite is an exhibit tag's text ("Exhibit 3, Pg 2"); source is "statement" | "csv" | "you".
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Payments = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const damages = () => (isNode ? require("./damages") : self.Damages);
  const str = v => (v == null ? "" : String(v));
  const KINDS = { payment: "Paid out", deposit: "Deposit", invoice: "Invoice", receipt: "Receipt" };
  const DAY = 24 * 60 * 60 * 1000;
  let seq = 0;
  const newId = () => `pay${Date.now().toString(36)}${(seq++).toString(36)}`;

  function state(caseData) {
    const p = caseData.payments && typeof caseData.payments === "object" && !Array.isArray(caseData.payments) ? caseData.payments : {};
    if (!Array.isArray(p.lines)) p.lines = [];
    caseData.payments = p;
    return p;
  }

  /** "03/04/2026", "3/4/26", "2026-03-04", "Mar 4, 2026" -> "2026-03-04", or "" */
  function isoDate(text) {
    const t = str(text).trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
    if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/.exec(t);
    if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; }
    m = /^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})/.exec(t);
    if (m) { const i = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m[1].slice(0, 3).toLowerCase()); if (i >= 0) return `${m[3]}-${String(i + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`; }
    return "";
  }

  /** What kind of document a page is, from its words */
  function documentKind(text) {
    const t = str(text).slice(0, 1500);
    if (/\binvoice\b/i.test(t) && !/\bstatement\b/i.test(t)) return "invoice";
    if (/\breceipt\b/i.test(t)) return "receipt";
    return "statement";
  }

  const DATE_AT_START = /^\s*(\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|\d{4}-\d{2}-\d{2}|[A-Z][a-z]{2}\.? \d{1,2},? \d{4})\s+/;
  const AMOUNT_AT_END = /\s(\(?-?\$?\s?\d[\d,]*\.\d{2}\)?)(?:\s+(?:CR|DR|-?\$?\d[\d,]*\.\d{2}))?\s*$/;

  /** Transactions on a statement page: lines that start with a date and end with an amount. year fills in "03/04". */
  function statementLines(text, { year = "" } = {}) {
    const out = [];
    const y = year || (/\b(20\d{2})\b/.exec(str(text)) || [])[1] || "";
    str(text).split(/\r?\n/).forEach(line => {
      const d = DATE_AT_START.exec(line);
      if (!d) return;
      const rest = line.slice(d[0].length);
      const a = AMOUNT_AT_END.exec(" " + rest);
      if (!a) return;
      const raw = a[1];
      let date = isoDate(d[1]);
      if (!date && /^\d{1,2}[/.-]\d{1,2}$/.test(d[1]) && y) date = isoDate(`${d[1]}/${y}`);
      const cents = damages().parseAmount(raw.replace(/[()$]/g, ""));
      if (!date || !cents) return;
      const description = rest.slice(0, rest.length - a[0].length + 1).replace(/\s+/g, " ").trim();
      if (!description || /^(beginning|ending|opening|closing) balance/i.test(description)) return;
      // Money in only when the line says so and the amount isn't shown as negative; everything else is paid out
      const deposit = /\b(deposit|credit|transfer from|refund|zelle from|payroll)\b/i.test(description) && !/\(|-/.test(raw);
      const row = { date, description: description.slice(0, 200), amount: Math.abs(cents), kind: deposit ? "deposit" : "payment" };
      if (/\(|-/.test(raw) || /\sCR\s*$/.test(rest)) row.shownNegative = true;   // a card statement's payment or credit
      out.push(row);
    });
    return out;
  }

  /** An invoice or receipt page: its date and its total (the largest "total" / "amount due" amount) */
  function documentTotal(text, kind) {
    const t = str(text);
    const re = /\b(total(?: due)?|amount due|balance due|amount paid|grand total)\b[^\d\n$]{0,20}\$?\s?(\d[\d,]*\.\d{2})/gi;
    let m, best = 0;
    while ((m = re.exec(t))) { const c = damages().parseAmount(m[2]); if (c > best) best = c; }
    if (!best) return null;
    const dm = /\b(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2}|[A-Z][a-z]{2,8}\.? \d{1,2},? \d{4})\b/.exec(t);
    const firstLine = t.split(/\r?\n/).map(l => l.trim()).find(l => l && !/^(invoice|receipt)\b/i.test(l)) || "";
    return { date: dm ? isoDate(dm[1]) : "", description: `${kind === "invoice" ? "Invoice" : "Receipt"}: ${firstLine.slice(0, 120)}`, amount: best, kind };
  }

  /** Everything found in the exhibits: [{ date, description, amount, kind, cite, source }] */
  function scanExhibits(exhibits) {
    const out = [];
    (exhibits || []).forEach(ex => {
      (ex.pages || []).forEach((p, i) => {
        const text = str(p && (p.rawText || p.textExtract || p.extractedText));
        if (!text.trim()) return;
        const cite = `${ex.id}, Pg ${i + 1}`;
        const kind = documentKind(text);
        if (kind === "statement") statementLines(text).forEach(l => out.push({ ...l, cite, source: "statement" }));
        else { const d = documentTotal(text, kind); if (d) out.push({ ...d, cite, source: kind }); }
      });
    });
    return out;
  }

  function splitCsvLine(line) {
    const out = []; let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ",") { out.push(cur); cur = ""; } else cur += ch;
    }
    out.push(cur);
    return out.map(s => s.trim());
  }

  /** A bank's CSV export: finds the date, description and amount (or debit/credit) columns by their headings */
  function parseCsv(text, cite) {
    const rows = str(text).split(/\r?\n/).filter(l => l.trim()).map(splitCsvLine);
    if (rows.length < 2) return { error: "The CSV has no rows." };
    const head = rows[0].map(h => h.toLowerCase());
    const col = re => head.findIndex(h => re.test(h));
    const di = col(/date/), de = col(/desc|memo|payee|name|details/), am = col(/^amount$|amount/), db = col(/debit|withdraw/), cr = col(/credit|deposit/);
    if (di < 0 || de < 0 || (am < 0 && db < 0 && cr < 0)) return { error: "Couldn't find Date, Description and Amount (or Debit/Credit) columns." };
    const lines = [];
    rows.slice(1).forEach((r, i) => {
      const date = isoDate(r[di]);
      let cents = null, kind = "payment";
      if (am >= 0 && r[am]) { cents = damages().parseAmount(r[am].replace(/[()$]/g, "")); if (cents != null && !/^\(|^-/.test(r[am].trim())) kind = "deposit"; }
      else if (db >= 0 && r[db]) { cents = damages().parseAmount(r[db].replace(/[$]/g, "")); kind = "payment"; }
      else if (cr >= 0 && r[cr]) { cents = damages().parseAmount(r[cr].replace(/[$]/g, "")); kind = "deposit"; }
      if (!date || !cents) return;
      lines.push({ date, description: str(r[de]).slice(0, 200), amount: Math.abs(cents), kind, cite: `${str(cite).replace(/^#\[|\]$/g, "")}`.trim(), source: "csv", row: i + 2 });
    });
    return { lines };
  }

  const sameLine = (a, b) => a.date === b.date && a.amount === b.amount && a.cite === b.cite && a.kind === b.kind;
  /** Adds lines not already there. Returns the added ones. */
  function add(caseData, lines) {
    const p = state(caseData);
    const added = [];
    (lines || []).forEach(l => {
      const line = { id: newId(), date: str(l.date), description: str(l.description).slice(0, 200), amount: Math.abs(Math.round(Number(l.amount))) || 0,
        kind: KINDS[l.kind] ? l.kind : "payment", cite: str(l.cite).replace(/^#\[|\]$/g, "").trim(), source: str(l.source || "you") };
      if (l.shownNegative) line.shownNegative = true;
      if (!line.amount || p.lines.some(x => sameLine(x, line))) return;
      p.lines.push(line); added.push(line);
    });
    return added;
  }

  /** Found lines marked against the trail: "have" (already there from the same page), "maybe" (the same date,
   *  amount and direction from another page or by hand: possibly the same money twice), or "new" */
  function review(caseData, lines) {
    const have = (caseData && caseData.payments && Array.isArray(caseData.payments.lines)) ? caseData.payments.lines : [];
    return (lines || []).map(l => {
      const line = { ...l, cite: str(l.cite).replace(/^#\[|\]$/g, "").trim() };
      const status = have.some(x => sameLine(x, line)) ? "have" : have.some(x => x.date === line.date && x.amount === line.amount && x.kind === line.kind) ? "maybe" : "new";
      return { ...line, status };
    });
  }

  /** Lines matching a search (description words), a date range and the direction (in: deposits, out: payments) */
  function filter(lines, { q = "", from = "", to = "", dir = "" } = {}) {
    const words = str(q).toLowerCase().split(/\s+/).filter(Boolean);
    return (lines || []).filter(l => (!from || str(l.date) >= from) && (!to || str(l.date) <= to)
      && (!dir || (dir === "in" ? l.kind === "deposit" : dir === "out" ? l.kind === "payment" : true))
      && words.every(w => `${str(l.description)} ${str(l.category)}`.toLowerCase().includes(w)));
  }

  /** Reading a statement page with a model: the request, and its reply as lines */
  const STATEMENT_SCHEMA = {
    type: "json_schema",
    json_schema: { name: "statement_lines", strict: false, schema: { type: "object", properties: {
      transactions: { type: "array", items: { type: "object", properties: {
        date: { type: "string", description: "Date as printed, e.g. 03/04/2026 or 03/04" },
        description: { type: "string" },
        amount: { type: "number", description: "Amount in dollars, positive" },
        direction: { type: "string", enum: ["in", "out"], description: "in: a deposit or credit; out: a payment, withdrawal, purchase or fee" } }, required: ["date", "description", "amount", "direction"] } } }, required: ["transactions"] } }
  };
  function statementMessages(text) {
    return [
      { role: "system", content: "You read bank and card statement pages. List every transaction row on the page: its date as printed, its description as printed, the amount in dollars and whether money went in or out. Leave out balances, totals, interest summaries and year-to-date figures. Never make up a row. Reply with JSON only." },
      { role: "user", content: `Statement page text:\n\n${str(text).slice(0, 12000)}` }
    ];
  }
  function fromModel(reply, { cite = "", year = "" } = {}) {
    const r = reply && typeof reply === "object" ? reply : {};
    const list = Array.isArray(r.transactions) ? r.transactions : Array.isArray(r) ? r : [];
    const out = [];
    for (const x of list) {
      if (!x || typeof x !== "object") continue;
      const raw = str(x.date).trim();
      let date = isoDate(raw);
      if (!date && /^\d{1,2}[/.-]\d{1,2}$/.test(raw) && year) date = isoDate(`${raw}/${year}`);
      if (!date && /^[A-Za-z]{3,9}\.?\s+\d{1,2}$/.test(raw) && year) date = isoDate(`${raw} ${year}`);   // "Jun 3"
      const cents = typeof x.amount === "number" ? Math.round(Math.abs(x.amount) * 100) : damages().parseAmount(str(x.amount).replace(/[()$-]/g, ""));
      const description = str(x.description).replace(/\s+/g, " ").trim().slice(0, 200);
      if (!date || !cents || !description || /^(beginning|ending|opening|closing) balance/i.test(description)) continue;
      out.push({ date, description, amount: Math.abs(cents), kind: x.direction === "in" ? "deposit" : "payment", cite, source: "statement" });
    }
    return out;
  }

  /** Statement pages in the exhibits: [{ ex, page, text, cite, year }] */
  function statementPages(exhibits) {
    const out = [];
    (exhibits || []).forEach(ex => (ex.pages || []).forEach((p, i) => {
      const text = str(p && (p.rawText || p.textExtract || p.extractedText));
      if (!text.trim() || documentKind(text) !== "statement" || !/\d{1,2}[/.-]\d{1,2}/.test(text) || !/\d\.\d{2}\b/.test(text)) return;
      out.push({ ex, page: i, text, cite: `${ex.id}, Pg ${i + 1}`, year: (/\b(20\d{2})\b/.exec(text) || [])[1] || "" });
    }));
    return out;
  }

  /** The trail: all lines in date order, with money paid out so far */
  function trail(caseData) {
    let paid = 0;
    return state(caseData).lines.slice().sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.cite.localeCompare(b.cite))
      .map(l => { if (l.kind === "payment") paid += l.amount; return { ...l, paidSoFar: paid }; });
  }

  const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
  const words = t => new Set(str(t).toLowerCase().replace(/^(invoice|receipt):\s*/, "").split(/[^a-z0-9]+/).filter(w => w.length > 3));
  const shareWord = (a, b) => { const A = words(a); return [...words(b)].some(w => A.has(w)); };

  /** Gaps and mismatches: [{ level, ids, text }] */
  function flags(caseData) {
    const lines = trail(caseData);
    const out = [];
    const money = c => damages().money(c);
    const pays = lines.filter(l => l.kind === "payment");
    lines.filter(l => l.kind === "invoice").forEach(inv => {
      const paid = pays.find(p => p.amount === inv.amount && (!inv.date || !p.date || (Date.parse(p.date) >= Date.parse(inv.date) - 3 * DAY && days(p.date, inv.date) <= 60)));
      if (!paid) out.push({ level: "warn", ids: [inv.id], text: `Invoice for ${money(inv.amount)}${inv.cite ? ` (${inv.cite})` : ""} has no matching payment within 60 days.` });
    });
    lines.filter(l => l.kind === "receipt").forEach(r => {
      if (!pays.some(p => p.amount === r.amount && (!r.date || !p.date || days(p.date, r.date) <= 5)))
        out.push({ level: "info", ids: [r.id], text: `Receipt for ${money(r.amount)}${r.cite ? ` (${r.cite})` : ""} doesn't match a payment on the statements.` });
    });
    pays.forEach((a, i) => pays.slice(i + 1).forEach(b => {
      if (a.amount === b.amount && a.date && b.date && days(a.date, b.date) <= 3 && shareWord(a.description, b.description))
        out.push({ level: "warn", ids: [a.id, b.id], text: `Possible double payment: ${money(a.amount)} on ${a.date} (${a.cite}) and ${b.date} (${b.cite}).` });
    }));
    // Months with nothing on any statement between the first and last statement month
    const months = [...new Set(lines.filter(l => l.source === "statement" || l.source === "csv").map(l => l.date.slice(0, 7)).filter(Boolean))].sort();
    if (months.length >= 2) {
      const [y0, m0] = months[0].split("-").map(Number), [y1, m1] = months[months.length - 1].split("-").map(Number);
      const missing = [];
      for (let y = y0, m = m0; y < y1 || (y === y1 && m <= m1); m === 12 ? (y++, m = 1) : m++) {
        const key = `${y}-${String(m).padStart(2, "0")}`;
        if (!months.includes(key)) missing.push(key);
      }
      if (missing.length) out.push({ level: "info", ids: [], text: `No statement transactions for ${missing.join(", ")}. A statement may be missing; ask for it in discovery.` });
    }
    return out;
  }

  /** Sends lines to Damages (kept, not proposed), skipping ones already there. Returns the Damages lines added. */
  function toDamages(caseData, ids, category = "Out-of-pocket") {
    const D = damages();
    const existing = D.state(caseData).lines;
    const added = [];
    state(caseData).lines.filter(l => ids.includes(l.id)).forEach(l => {
      if (existing.some(d => d.cite === l.cite && d.amount === l.amount && d.date === l.date)) return;
      const line = D.addLine(caseData, { category, description: l.description, amount: l.amount, date: l.date, cite: l.cite });
      if (!line.error) added.push(line);
    });
    return added;
  }

  /** The opening and closing balances printed on a statement's text, in cents (negative when shown with - or ( )), or null */
  const BAL_AMT = "(\\(?-?\\$?\\s?\\d[\\d,]*\\.\\d{2}\\)?)";
  const OPEN_RE = new RegExp(`\\b(?:beginning|opening|previous|starting|prior)\\s+balance\\b[^\\n$\\d(-]{0,40}${BAL_AMT}`, "i");
  const CLOSE_RE = new RegExp(`\\b(?:ending|closing|new)\\s+balance\\b[^\\n$\\d(-]{0,40}${BAL_AMT}`, "i");
  const signed = raw => { const c = damages().parseAmount(str(raw).replace(/[()$\s-]/g, "")); return c == null ? null : (/^\s*\(|-/.test(raw) ? -c : c); };
  function balances(text) {
    const t = str(text), o = OPEN_RE.exec(t), c = CLOSE_RE.exec(t);
    return { opening: o ? signed(o[1]) : null, closing: c ? signed(c[1]) : null };
  }

  /**
   * Does a statement add up? The opening balance, plus money in, less money out, should be the closing balance on a
   * bank statement; on a card statement purchases add to what's owed and payments take it down. When it is off by
   * twice one row's amount, that row was probably read the wrong way round (in for out). lines: the rows read from
   * this exhibit's pages (text reader or model). Returns null when the balances aren't printed, else
   * { exhibit, opening, closing, moneyIn, moneyOut, rows, ok, way: "bank"|"card", diff, flip: [row] }
   */
  function balanceCheck(exhibit, lines) {
    const ex = exhibit || {}, text = (ex.pages || []).map(p => str(p && (p.rawText || p.textExtract || p.extractedText))).join("\n");
    const { opening, closing } = balances(text);
    if (opening == null || closing == null) return null;
    const mine = (lines || []).filter(l => str(l.cite).replace(/^#\[|\]$/g, "").startsWith(`${ex.id}, Pg`) && (l.kind === "payment" || l.kind === "deposit"));
    const sum = f => mine.filter(f).reduce((t, l) => t + l.amount, 0);
    const bankIn = sum(l => l.kind === "deposit"), bankOut = sum(l => l.kind === "payment");
    // On a card statement a payment or credit is shown negative; charges are the rest
    const cardPaid = sum(l => l.kind === "deposit" || l.shownNegative), cardCharged = sum(l => l.kind === "payment" && !l.shownNegative);
    const bank = opening + bankIn - bankOut - closing, card = opening + cardCharged - cardPaid - closing;
    // A card statement says so (a minimum payment, a credit limit, a "new balance" in place of an ending one); anything
    // else is checked as a bank account, so a misread row can't be hidden by adding it up the other way
    const way = /\b(minimum payment|credit limit|available credit)\b/i.test(text) || (/\bnew balance\b/i.test(text) && !/\b(ending|closing) balance\b/i.test(text)) ? "card" : "bank";
    const moneyIn = way === "card" ? cardPaid : bankIn, moneyOut = way === "card" ? cardCharged : bankOut;
    const diff = way === "card" ? card : bank;
    const isIn = l => (way === "card" ? l.kind === "deposit" || !!l.shownNegative : l.kind === "deposit");
    const flip = diff ? mine.filter(l => 2 * l.amount === Math.abs(diff) && ((way === "bank") === ((diff > 0) === isIn(l)))) : [];
    return { exhibit: ex.id, opening, closing, moneyIn, moneyOut, rows: mine.length, ok: diff === 0, way, diff, flip };
  }
  /** balanceCheck for every exhibit that has rows in lines, counting the rows already kept in the trail as well
   *  (a row added by hand closes the gap). caseData is optional. */
  function balanceChecks(exhibits, lines, caseData = null) {
    const kept = caseData && caseData.payments && Array.isArray(caseData.payments.lines) ? caseData.payments.lines : [];
    lines = [...(lines || []), ...kept.filter(k => !(lines || []).some(l => sameLine(l, k)))];
    const cites = new Set((lines || []).map(l => str(l.cite).replace(/^#\[|\]$/g, "").split(", Pg")[0]));
    return (exhibits || []).filter(ex => ex && cites.has(ex.id)).map(ex => balanceCheck(ex, lines)).filter(Boolean);
  }
  /** What a balance check says, in a sentence */
  function balanceText(c) {
    const m = v => damages().money(v);
    const sum = c.way === "card" ? `${m(c.opening)} owed, plus ${m(c.moneyOut)} charged, less ${m(c.moneyIn)} paid` : `${m(c.opening)}, plus ${m(c.moneyIn)} in, less ${m(c.moneyOut)} out`;
    if (c.ok) return `${c.exhibit} adds up: ${sum} is the ${m(c.closing)} the statement ends with.`;
    const got = c.way === "card" ? c.opening + c.moneyOut - c.moneyIn : c.opening + c.moneyIn - c.moneyOut;
    return `${c.exhibit} doesn't add up: ${sum} is ${m(got)}, but the statement ends with ${m(c.closing)} (off by ${m(Math.abs(c.diff))}). ${c.flip.length ? `"${c.flip[0].description}" (${m(c.flip[0].amount)}) was probably read the wrong way round.` : "A row may be missing or read wrong; check the pages."}`;
  }

  return { KINDS, state, isoDate, documentKind, statementLines, balances, balanceCheck, balanceChecks, balanceText, documentTotal, scanExhibits, parseCsv, add, review, filter, STATEMENT_SCHEMA, statementMessages, fromModel, statementPages, trail, flags, toDamages };
});
