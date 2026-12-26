// This month (#1383): a records matter's month on one page. What came in (notes, events, money, sales, service),
// which dates passed and which come next month, and what needs a look. It only reads what is kept and adds it up;
// it says nothing about what to do with the numbers. Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MonthReview = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const isNode = typeof module === "object" && module.exports;
  const mod = (file, name) => { try { return isNode ? require(`./${file}`) : self[name]; } catch { return null; } };
  const str = v => (v == null ? "" : String(v));
  const arr = v => (Array.isArray(v) ? v : []);
  const obj = v => (v && typeof v === "object" ? v : {});
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const two = n => String(n).padStart(2, "0");
  const isMonth = m => /^\d{4}-(0[1-9]|1[0-2])$/.test(str(m));
  const label = m => (isMonth(m) ? `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` : "");
  const shift = (m, by) => { const n = Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1 + by; return `${Math.floor(n / 12)}-${two((n % 12) + 1)}`; };
  const pretty = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(iso)); return m ? `${MONTHS[m[2] - 1].slice(0, 3)} ${Number(m[3])}` : str(iso); };
  const money = cents => `${cents < 0 ? "-" : ""}$${(Math.abs(Math.round(cents)) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const clip = (t, n = 110) => { const s = str(t).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

  /** "May 17, 2026", "2026-05-17" or "5/17/2026" → "2026-05-17" (or "") */
  function isoOf(text) {
    const t = str(text).trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = /^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})/.exec(t);
    if (m) { const i = MONTHS.findIndex(x => x.toLowerCase().startsWith(m[1].slice(0, 3).toLowerCase())); return i < 0 ? "" : `${m[3]}-${two(i + 1)}-${two(m[2])}`; }
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
    return m ? `${m[3]}-${two(m[1])}-${two(m[2])}` : "";
  }

  /**
   * One month of a matter:
   * { month, label, prev, next, money: { out, in, billed, lines, biggest[] }, sales: { count, total },
   *   notes: { count, first[] }, events[], service[], passed[], coming[], look[], empty }
   * Money is in cents. `passed` are dates that fell in the month (done or not); `coming` fall in the next one.
   */
  function build(caseData, { month = "", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), farm = true } = {}) {
    const c = obj(caseData);
    const m = isMonth(month) ? month : today.slice(0, 7);
    const within = d => str(d).slice(0, 7) === m;
    const nextMonth = shift(m, 1);

    const lines = arr(obj(c.payments).lines).filter(l => l && within(l.date));
    const sumOf = kinds => lines.filter(l => kinds.includes(l.kind)).reduce((a, l) => a + (Number(l.amount) || 0), 0);
    const paid = lines.filter(l => l.kind === "payment" || l.kind === "receipt");
    const moneyPart = {
      out: sumOf(["payment", "receipt"]), in: sumOf(["deposit"]), billed: sumOf(["invoice"]), lines: lines.length,
      biggest: paid.slice().sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0)).slice(0, 3).map(l => ({ date: str(l.date), description: clip(l.description, 80), amount: Number(l.amount) || 0, cite: str(l.cite) }))
    };

    const sold = arr(obj(c.sales).entries).filter(e => e && within(e.on));
    const sales = { count: sold.length, total: sold.reduce((a, e) => a + Math.round((Number(e.qty) || 0) * (Number(e.cents) || 0)), 0) };

    const jotted = arr(c.testify).filter(n => n && !n.archived && within(n.createdAt));
    const notes = { count: jotted.length, first: jotted.slice(0, 3).map(n => clip(str(n.text).replace(/#\S+/g, ""))) };

    const events = arr(c.timeline).map(e => ({ date: isoOf(e && e.date), text: clip(str(e && e.event).replace(/#\[[^\]]*\]/g, "")) })).filter(e => within(e.date)).sort((a, b) => a.date.localeCompare(b.date));

    const service = [];
    for (const item of arr(c.equipment)) for (const l of arr(item && item.log)) if (l && within(l.date)) service.push({ date: str(l.date), item: str(item.name), what: clip(l.text || l.what, 80), cost: Number(l.cost) || 0 });
    service.sort((a, b) => a.date.localeCompare(b.date));

    const renewals = arr(c.renewals).filter(r => r && r.due);
    const row = r => ({ date: str(r.due), title: str(r.title), done: !!r.done, past: !r.done && str(r.due) < today });
    const passed = renewals.filter(r => within(r.due)).map(row).sort((a, b) => a.date.localeCompare(b.date));
    const coming = renewals.filter(r => !r.done && str(r.due).slice(0, 7) === nextMonth).map(row).sort((a, b) => a.date.localeCompare(b.date));

    const RO = mod("records-overview", "RecordsOverview");
    let look = [];
    try { look = RO ? RO.overview(c, { today, farm }).filter(a => a.flags.length).map(a => ({ area: a.label, open: a.open, first: clip(a.flags[0], 160), count: a.flags.length })) : []; } catch { look = []; }

    const empty = !lines.length && !sold.length && !jotted.length && !events.length && !service.length && !passed.length;
    return { month: m, label: label(m), prev: shift(m, -1), next: nextMonth, nextLabel: label(nextMonth), money: moneyPart, sales, notes, events, service, passed, coming, look, empty };
  }

  /** The months that have anything in them, newest first, always with the current one */
  function months(caseData, { today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const c = obj(caseData), seen = new Set([today.slice(0, 7)]);
    const add = d => { const m = str(d).slice(0, 7); if (isMonth(m)) seen.add(m); };
    arr(obj(c.payments).lines).forEach(l => add(l && l.date));
    arr(obj(c.sales).entries).forEach(e => add(e && e.on));
    arr(c.testify).forEach(n => add(n && n.createdAt));
    arr(c.timeline).forEach(e => add(isoOf(e && e.date)));
    arr(c.equipment).forEach(i => arr(i && i.log).forEach(l => add(l && l.date)));
    arr(c.renewals).forEach(r => add(r && r.due));
    return [...seen].sort().reverse();
  }

  /** The month as plain lines, for the agent and for copying */
  function text(r) {
    const out = [`${r.label}`];
    if (r.empty) out.push("Nothing was kept for this month.");
    if (r.money.lines) out.push(`Money: ${money(r.money.out)} paid out, ${money(r.money.in)} deposited${r.money.billed ? `, ${money(r.money.billed)} billed` : ""} (${r.money.lines} line${r.money.lines === 1 ? "" : "s"}).`, ...r.money.biggest.map(b => `  - ${pretty(b.date)}: ${b.description}, ${money(b.amount)}${b.cite ? ` [${b.cite}]` : ""}`));
    if (r.sales.count) out.push(`Sales: ${r.sales.count}, ${money(r.sales.total)} in all.`);
    if (r.notes.count) out.push(`Notes: ${r.notes.count}.`, ...r.notes.first.map(n => `  - ${n}`));
    if (r.events.length) out.push("What happened:", ...r.events.map(e => `  - ${pretty(e.date)}: ${e.text}`));
    if (r.service.length) out.push("Service and repairs:", ...r.service.map(s => `  - ${pretty(s.date)}: ${s.item}, ${s.what}${s.cost ? `, ${money(s.cost)}` : ""}`));
    if (r.passed.length) out.push("Dates this month:", ...r.passed.map(p => `  - ${pretty(p.date)}: ${p.title}${p.done ? " (done)" : p.past ? " (past, not marked done)" : ""}`));
    out.push(r.coming.length ? `Coming in ${r.nextLabel}:` : `Nothing is due in ${r.nextLabel}.`, ...r.coming.map(p => `  - ${pretty(p.date)}: ${p.title}`));
    if (r.look.length) out.push("Needs a look now:", ...r.look.map(l => `  - ${l.area}: ${l.first}${l.count > 1 ? ` (and ${l.count - 1} more)` : ""}`));
    return out.join("\n");
  }

  return { build, months, text, label, shift, isoOf, money, pretty, isMonth };
});
