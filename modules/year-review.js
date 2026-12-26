// This year (#1396): a records matter's year on one or two pages, built from the month review's own pieces so the
// numbers agree with twelve months added up. Money in and out by month, the largest payments, sales, service and
// repairs, the dates that came around, and what still needs a look. It reads and adds up; it gives no advice.
// Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.YearReview = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const isNode = typeof module === "object" && module.exports;
  const mod = (file, name) => { try { return isNode ? require(`./${file}`) : self[name]; } catch { return null; } };
  const MR = () => mod("month-review", "MonthReview");
  const str = v => (v == null ? "" : String(v));
  const arr = v => (Array.isArray(v) ? v : []);
  const obj = v => (v && typeof v === "object" ? v : {});
  const isYear = y => /^(19|20)\d{2}$/.test(str(y));
  const two = n => String(n).padStart(2, "0");

  /**
   * One year of a matter:
   * { year, prev, next, months: [{ month, short, out, in, billed, sales, events, notes, service, empty }],
   *   totals: { out, in, billed, lines, sales, salesCount, events, notes, serviceCost, serviceCount },
   *   biggest[], service[], dates[], look[], peak, empty }
   * Money is in cents. `peak` is the largest monthly money figure, for drawing the bars.
   */
  function build(caseData, { year = "", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), farm = true, compare = true } = {}) {
    const M = MR(), c = obj(caseData);
    const y = isYear(year) ? str(year) : today.slice(0, 4);
    const built = Array.from({ length: 12 }, (_, i) => M.build(c, { month: `${y}-${two(i + 1)}`, today, farm }));
    const months = built.map(b => ({ month: b.month, short: M.label(b.month).slice(0, 3), out: b.money.out, in: b.money.in, billed: b.money.billed, lines: b.money.lines,
      sales: b.sales.total, salesCount: b.sales.count, events: b.events.length, notes: b.notes.count, service: b.service.length, empty: b.empty }));
    const sum = k => months.reduce((a, m) => a + (m[k] || 0), 0);
    const service = built.flatMap(b => b.service);
    const totals = { out: sum("out"), in: sum("in"), billed: sum("billed"), lines: sum("lines"), sales: sum("sales"), salesCount: sum("salesCount"), events: sum("events"), notes: sum("notes"),
      serviceCost: service.reduce((a, s) => a + (s.cost || 0), 0), serviceCount: service.length };
    // The largest payments of the year: from every line, not only each month's top three
    const paid = arr(obj(c.payments).lines).filter(l => l && str(l.date).slice(0, 4) === y && (l.kind === "payment" || l.kind === "receipt"));
    const biggest = paid.slice().sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0)).slice(0, 5)
      .map(l => ({ date: str(l.date), description: str(l.description).replace(/\s+/g, " ").trim().slice(0, 80), amount: Number(l.amount) || 0, cite: str(l.cite) }));
    const dates = built.flatMap(b => b.passed);
    // The year before, beside it (#1407). A year still running is set against the same months of the year before,
    // so nine months are not compared with twelve. Numbers and differences only.
    let before = null;
    if (compare && !months.every(m => m.empty)) {
      const last = build(c, { year: String(Number(y) - 1), today, farm, compare: false });
      const through = y === today.slice(0, 4) ? Number(today.slice(5, 7)) : 12;
      if (!last.empty) {
        const upTo = list => list.slice(0, through);
        const add = (list, f) => upTo(list).reduce((a, m) => a + f(m), 0);
        const lastService = last.service.filter(s => Number(str(s.date).slice(5, 7)) <= through).reduce((a, s) => a + (s.cost || 0), 0);
        const thisService = service.filter(s => Number(str(s.date).slice(5, 7)) <= through).reduce((a, s) => a + (s.cost || 0), 0);
        const rows = [
          { key: "out", label: "Paid out", now: add(months, m => m.out), then: add(last.months, m => m.out) },
          { key: "in", label: "Money in", now: add(months, m => m.in + m.sales), then: add(last.months, m => m.in + m.sales) },
          { key: "service", label: "Service and repairs", now: thisService, then: lastService }
        ].map(r => ({ ...r, diff: r.now - r.then }));
        before = { year: last.year, through, whole: through === 12, span: through === 12 ? last.year : `${M.label(`${last.year}-01`).split(" ")[0]} to ${M.label(`${last.year}-${two(through)}`)}`,
          rows, months: last.months.map(m => ({ out: m.out, in: m.in + m.sales })) };
      }
    }
    const peak = Math.max(0, ...months.map(m => Math.max(m.out, m.in + m.sales)), ...(before ? before.months.map(m => Math.max(m.out, m.in)) : []));
    return { year: y, prev: String(Number(y) - 1), next: String(Number(y) + 1), months, totals, biggest, service, dates, look: built[0].look, peak, before, empty: months.every(m => m.empty) };
  }

  /** The years that have anything in them, newest first, always with the current one */
  function years(caseData, { today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    return [...new Set([today.slice(0, 4), ...MR().months(caseData, { today }).map(m => m.slice(0, 4))])].sort().reverse();
  }

  /** The year as plain lines, for the agent and for copying */
  function text(r) {
    const M = MR(), money = M.money, out = [`${r.year}`];
    if (r.empty) { out.push("Nothing was kept for this year."); return out.join("\n"); }
    const t = r.totals;
    if (t.lines) out.push(`Money: ${money(t.out)} paid out, ${money(t.in)} deposited${t.billed ? `, ${money(t.billed)} billed` : ""} (${t.lines} line${t.lines === 1 ? "" : "s"}).`);
    if (t.salesCount) out.push(`Sales: ${t.salesCount}, ${money(t.sales)} in all.`);
    if (r.before) {
      const signed = c => `${c > 0 ? "+" : c < 0 ? "-" : ""}${money(Math.abs(c))}`;
      out.push(`Against ${r.before.span}:`, ...r.before.rows.filter(x => x.now || x.then).map(x => `  - ${x.label}: ${money(x.now)}, was ${money(x.then)} (${x.diff ? signed(x.diff) : "the same"})`));
    }
    out.push("By month:", ...r.months.filter(m => !m.empty).map(m => `  - ${m.short}: ${money(m.out)} out, ${money(m.in + m.sales)} in${m.events ? `, ${m.events} event${m.events === 1 ? "" : "s"}` : ""}${m.notes ? `, ${m.notes} note${m.notes === 1 ? "" : "s"}` : ""}`));
    if (r.biggest.length) out.push("Largest payments:", ...r.biggest.map(b => `  - ${M.pretty(b.date)}: ${b.description}, ${money(b.amount)}${b.cite ? ` (${b.cite})` : ""}`));
    if (r.service.length) out.push(`Service and repairs: ${r.service.length}${t.serviceCost ? `, ${money(t.serviceCost)} in all` : ""}.`, ...r.service.map(s => `  - ${M.pretty(s.date)}: ${s.item}, ${s.what}${s.cost ? `, ${money(s.cost)}` : ""}`));
    if (r.dates.length) out.push("Dates that came around:", ...r.dates.map(p => `  - ${M.pretty(p.date)}: ${p.title}${p.done ? " (done)" : p.past ? " (past, not marked done)" : ""}`));
    if (r.look.length) out.push("Needs a look now:", ...r.look.map(l => `  - ${l.area}: ${l.first}${l.count > 1 ? ` (and ${l.count - 1} more)` : ""}`));
    return out.join("\n");
  }

  return { build, years, text, isYear };
});
