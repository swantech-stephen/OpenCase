// Sales log (#1320, part of #1071): what sold at the counter, day by day. A stand or small shop has no record of what
// it sold unless someone writes it down; this keeps each sale with its date, item, how many, the price at the time and
// how it was paid. Entries come from the Sales log window, the Stand board phone app (a Sold tally, accepted in Phone
// apps) or the assistant. Records only: nothing here says what tax is owed on a sale.
//
//   caseData.sales = { entries: [{ id: SL1, on (YYYY-MM-DD), item, qty, cents (price for one), unit, paid: cash | card |
//     other, note, by: "you" | "phone" | "agent" }] }
//
// Pure logic with no DOM code, shared by the browser (window.Sales) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Sales = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const MAX = 20000;
  const PAID = { cash: "Cash", card: "Card", other: "Other" };
  const BY = { you: "On the computer", phone: "From the phone", agent: "By the assistant" };
  const str = v => (v == null ? "" : String(v));
  const clip = (v, n) => str(v).replace(/\s+/g, " ").trim().slice(0, n);
  const money = c => `${c < 0 ? "-" : ""}$${(Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const realDay = d => ISO.test(str(d)) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;

  /** "$4.50", "4.5", "4", "1,200" -> cents, or null */
  function parseCents(v) {
    if (typeof v === "number") return Number.isFinite(v) && v >= 0 && v <= 1e7 ? Math.round(v * 100) : null;
    const t = str(v).replace(/[$,\s]/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
    const c = Math.round(Number(t) * 100);
    return c <= 1e9 ? c : null;
  }
  /** How many: a number above 0, to two places (1.5 lb), or null */
  function parseQty(v) {
    const n = Number(str(v == null || v === "" ? 1 : v).replace(/[,\s]/g, ""));
    return Number.isFinite(n) && n > 0 && n <= 100000 ? Math.round(n * 100) / 100 : null;
  }

  /** The entries, without changing the matter */
  function read(caseData) {
    const s = caseData && caseData.sales && typeof caseData.sales === "object" ? caseData.sales : {};
    return (Array.isArray(s.entries) ? s.entries : []).filter(e => e && e.id && ISO.test(str(e.on)) && str(e.item));
  }
  function state(caseData) {
    if (!caseData.sales || typeof caseData.sales !== "object" || Array.isArray(caseData.sales)) caseData.sales = {};
    if (!Array.isArray(caseData.sales.entries)) caseData.sales.entries = [];
    return caseData.sales;
  }
  const total = e => Math.round((Number(e.qty) || 0) * (Number(e.cents) || 0));

  function clean(f, base = {}) {
    const x = { ...base, ...(f && typeof f === "object" ? f : {}) };
    const item = clip(x.item, 80);
    if (!item) return { error: "Say what was sold." };
    const on = str(x.on || todayIso());
    if (!realDay(on)) return { error: "Pick the day of the sale." };
    const qty = parseQty(x.qty);
    if (qty == null) return { error: "How many should be a number above 0." };
    // an entry already kept carries cents; a new one carries a price in dollars
    const cents = f && f.price != null && f.price !== "" ? parseCents(f.price) : Number.isInteger(x.cents) && x.cents >= 0 ? x.cents : null;
    if (cents == null) return { error: "Write the price for one as a number, like 4.50." };
    return { entry: { on, item, qty, cents, unit: clip(x.unit, 20), paid: PAID[x.paid] ? x.paid : "cash", note: clip(x.note, 200), by: BY[x.by] ? x.by : "you" } };
  }

  /** Adds a sale: { on, item, qty, price (dollars for one), unit, paid, note, by } */
  function add(caseData, fields) {
    if (read(caseData).length >= MAX) return { error: `The sales log holds ${MAX.toLocaleString("en-US")} sales. Download it and remove old years first.` };
    const c = clean(fields);
    if (c.error) return c;
    const s = state(caseData);
    const id = `SL${s.entries.reduce((m, e) => Math.max(m, Number(str(e && e.id).slice(2)) || 0), 0) + 1}`;
    const entry = { id, ...c.entry };
    s.entries.push(entry);
    return { entry };
  }
  function edit(caseData, id, fields) {
    const e = state(caseData).entries.find(x => x && x.id === id);
    if (!e) return { error: `No sale ${id}.` };
    const c = clean(fields, e);
    if (c.error) return c;
    Object.assign(e, c.entry, { by: e.by || "you" });
    return { entry: e };
  }
  function remove(caseData, id) {
    const s = state(caseData), n = s.entries.length;
    s.entries = s.entries.filter(x => x && x.id !== id);
    return s.entries.length < n ? { ok: true } : { error: `No sale ${id}.` };
  }

  /**
   * What a sale sent by the Stand board phone app says: meta { item, qty, price, unit, paid, on }. { entry fields } or
   * { error }. The day is the phone's own date for the sale.
   */
  function fromPhone(item) {
    const m = item && item.meta && typeof item.meta === "object" ? item.meta : {};
    const on = realDay(str(m.on)) ? str(m.on) : str(item && (item.at || item.receivedAt)).slice(0, 10);
    // no day at all is refused, not filed under today
    return { item: m.item, qty: m.qty, price: m.price, unit: m.unit, paid: m.paid, on: on || "unknown", note: item && item.text, by: "phone" };
  }

  /** Entries newest first; { from, to, item } narrow them. Each gets total (cents) */
  function list(caseData, { from = "", to = "", item = "" } = {}) {
    const want = clip(item, 80).toLowerCase();
    return read(caseData).filter(e => (!from || e.on >= from) && (!to || e.on <= to) && (!want || e.item.toLowerCase() === want))
      .map(e => ({ ...e, qty: Number(e.qty) || 0, cents: Number(e.cents) || 0, total: total(e), paid: PAID[e.paid] ? e.paid : "cash", by: BY[e.by] ? e.by : "you" }))
      .sort((a, b) => b.on.localeCompare(a.on) || (Number(b.id.slice(2)) || 0) - (Number(a.id.slice(2)) || 0));
  }

  const sum = rows => ({ sales: rows.length, total: rows.reduce((t, e) => t + e.total, 0), cash: rows.filter(e => e.paid === "cash").reduce((t, e) => t + e.total, 0), card: rows.filter(e => e.paid === "card").reduce((t, e) => t + e.total, 0), other: rows.filter(e => e.paid === "other").reduce((t, e) => t + e.total, 0) });
  const group = (rows, key) => { const m = new Map(); rows.forEach(e => { const k = key(e); if (!m.has(k)) m.set(k, []); m.get(k).push(e); }); return m; };

  /** Totals by day, newest first: [{ on, sales, total, cash, card, other }] */
  function byDay(caseData, opts) {
    return [...group(list(caseData, opts), e => e.on)].map(([on, rows]) => ({ on, ...sum(rows) })).sort((a, b) => b.on.localeCompare(a.on));
  }
  /** Totals by month, newest first: [{ month: "2026-07", ... }] */
  function byMonth(caseData, opts) {
    return [...group(list(caseData, opts), e => e.on.slice(0, 7))].map(([month, rows]) => ({ month, ...sum(rows) })).sort((a, b) => b.month.localeCompare(a.month));
  }
  /** Totals by item, biggest first: [{ item, qty, total, sales }] (the same item in another capitalisation counts once) */
  function byItem(caseData, opts) {
    return [...group(list(caseData, opts), e => e.item.toLowerCase())].map(([, rows]) => ({ item: rows[rows.length - 1].item, qty: Math.round(rows.reduce((t, e) => t + e.qty, 0) * 100) / 100, total: rows.reduce((t, e) => t + e.total, 0), sales: rows.length }))
      .sort((a, b) => b.total - a.total || a.item.localeCompare(b.item));
  }
  function totals(caseData, opts) { return sum(list(caseData, opts)); }

  /** Years with a sale, newest first */
  function years(caseData) { return [...new Set(read(caseData).map(e => e.on.slice(0, 4)))].sort().reverse(); }

  /** The log as a CSV file's text, oldest first; { year } keeps one year */
  function csv(caseData, { year = "", from = "", to = "" } = {}) {
    const q = v => { const s = str(v).replace(/^([=+\-@])/, "'$1"); return /[",\n']/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const rows = list(caseData, { from, to }).filter(e => !year || e.on.startsWith(String(year))).reverse();
    return [["Date", "Item", "How many", "Unit", "Price for one", "Total", "Paid by", "Note", "Entered"].join(","),
      ...rows.map(e => [e.on, q(e.item), e.qty, q(e.unit), (e.cents / 100).toFixed(2), (e.total / 100).toFixed(2), PAID[e.paid], q(e.note), BY[e.by]].join(","))].join("\r\n") + "\r\n";
  }

  /** A short text of the log for the assistant: recent days, this month and the best sellers */
  function forAgent(caseData, { today = todayIso() } = {}) {
    const all = list(caseData);
    if (!all.length) return { sales: 0, note: "No sales recorded yet." };
    const month = today.slice(0, 7);
    return {
      sales: all.length,
      today: { ...sum(all.filter(e => e.on === today)) },
      thisMonth: (byMonth(caseData).find(m => m.month === month) || { month, sales: 0, total: 0 }),
      days: byDay(caseData).slice(0, 14).map(d => ({ on: d.on, sales: d.sales, total: money(d.total) })),
      items: byItem(caseData).slice(0, 15).map(i => ({ item: i.item, qty: i.qty, total: money(i.total) })),
      recent: all.slice(0, 20).map(e => ({ id: e.id, on: e.on, item: e.item, qty: e.qty, price: money(e.cents), total: money(e.total), paid: e.paid }))
    };
  }

  return { PAID, BY, MAX, money, parseCents, parseQty, read, add, edit, remove, fromPhone, list, byDay, byMonth, byItem, totals, years, csv, forAgent };
});
