// This year (#1396): a year of a records matter, built from the month review's pieces
const test = require("node:test");
const assert = require("node:assert/strict");
const Y = require("../modules/year-review");
const M = require("../modules/month-review");

const matter = () => ({
  payments: { lines: [
    { id: "a", date: "2026-03-01", description: "Pasture rent", amount: 90000, kind: "payment", cite: "Exhibit 3, Pg 1" },
    { id: "b", date: "2026-05-12", description: "Tractor service", amount: 41275, kind: "receipt" },
    { id: "c", date: "2026-05-20", description: "Egg sales deposit", amount: 30000, kind: "deposit" },
    { id: "d", date: "2026-09-21", description: "Feed order", amount: 18640, kind: "payment" },
    { id: "e", date: "2026-09-25", description: "Hay invoice", amount: 5000, kind: "invoice" },
    { id: "f", date: "2025-11-02", description: "Last year's seed", amount: 7000, kind: "payment" }] },
  sales: { entries: [{ id: "s1", on: "2026-06-06", qty: 10, cents: 500 }] },
  timeline: [{ date: "2026-05-12", event: "Valley Tractor did the 250-hour service." }],
  testify: [{ id: "n1", text: "Fence down by the creek", createdAt: "2026-09-03T10:00:00Z" }],
  equipment: [{ id: "t", name: "Utility tractor", log: [{ date: "2026-05-12", text: "250-hour service", cost: 41275 }] }],
  renewals: [{ id: "r1", title: "Stall permit", due: "2026-04-06", done: true }, { id: "r2", title: "Truck tag", due: "2026-11-30" }]
});

test("the year agrees with its twelve months added up", () => {
  const c = matter(), r = Y.build(c, { year: "2026", today: "2026-12-23" });
  const months = Array.from({ length: 12 }, (_, i) => M.build(c, { month: `2026-${String(i + 1).padStart(2, "0")}`, today: "2026-12-23" }));
  assert.strictEqual(r.totals.out, months.reduce((a, m) => a + m.money.out, 0));
  assert.strictEqual(r.totals.in, months.reduce((a, m) => a + m.money.in, 0));
  assert.strictEqual(r.totals.sales, months.reduce((a, m) => a + m.sales.total, 0));
  assert.deepStrictEqual([r.totals.out, r.totals.in, r.totals.billed, r.totals.sales, r.totals.lines], [149915, 30000, 5000, 5000, 5]);
  assert.strictEqual(r.months.length, 12);
  assert.deepStrictEqual(r.months.filter(m => !m.empty).map(m => m.short), ["Mar", "Apr", "May", "Jun", "Sep", "Nov"]);
  assert.strictEqual(r.peak, 90000);
});

test("largest payments, service, dates and the years with records", () => {
  const r = Y.build(matter(), { year: "2026", today: "2026-12-23" });
  assert.deepStrictEqual(r.biggest.map(b => [b.description, b.amount]), [["Pasture rent", 90000], ["Tractor service", 41275], ["Feed order", 18640]]);
  assert.deepStrictEqual([r.totals.serviceCount, r.totals.serviceCost], [1, 41275]);
  assert.deepStrictEqual(r.dates.map(d => [d.title, d.done, d.past]), [["Stall permit", true, false], ["Truck tag", false, true]]);
  assert.deepStrictEqual([r.prev, r.next], ["2025", "2027"]);
  assert.deepStrictEqual(Y.years(matter(), { today: "2026-12-23" }), ["2026", "2025"]);
  assert.deepStrictEqual(Y.years({}, { today: "2026-12-23" }), ["2026"]);
});

test("the default year is today's, an empty year says so, and the text reads as a short page", () => {
  assert.strictEqual(Y.build(matter(), { today: "2025-12-01" }).year, "2025");
  assert.strictEqual(Y.build(matter(), { year: "not a year", today: "2026-02-01" }).year, "2026");
  const empty = Y.build({}, { year: "2024", today: "2026-12-23" });
  assert.strictEqual(empty.empty, true);
  assert.strictEqual(Y.text(empty), "2024\nNothing was kept for this year.");
  const text = Y.text(Y.build(matter(), { year: "2026", today: "2026-12-23" }));
  assert.match(text, /^2026\nMoney: \$1,499\.15 paid out, \$300\.00 deposited, \$50\.00 billed \(5 lines\)\.\nSales: 1, \$50\.00 in all\.\nBy month:/);
  assert.match(text, /  - May: \$412\.75 out, \$300\.00 in, 1 event/);
  assert.match(text, /Largest payments:\n  - Mar 1: Pasture rent, \$900\.00 \(Exhibit 3, Pg 1\)/);
  assert.match(text, /Service and repairs: 1, \$412\.75 in all\./);
  assert.match(text, /Truck tag \(past, not marked done\)/);
  assert.ok(Y.isYear("2026") && !Y.isYear("26") && !Y.isYear("2026-01"));
});
