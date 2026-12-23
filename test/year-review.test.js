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
  assert.match(text, /^2026\nMoney: \$1,499\.15 paid out, \$300\.00 deposited, \$50\.00 billed \(5 lines\)\.\nSales: 1, \$50\.00 in all\.\nAgainst 2025:\n(  - [^\n]+\n){3}By month:/);
  assert.match(text, /  - May: \$412\.75 out, \$300\.00 in, 1 event/);
  assert.match(text, /Largest payments:\n  - Mar 1: Pasture rent, \$900\.00 \(Exhibit 3, Pg 1\)/);
  assert.match(text, /Service and repairs: 1, \$412\.75 in all\./);
  assert.match(text, /Truck tag \(past, not marked done\)/);
  assert.ok(Y.isYear("2026") && !Y.isYear("26") && !Y.isYear("2026-01"));
});

test("last year beside this year (#1407): the same months while the year is running, the whole year after", () => {
  const c = matter();
  c.payments.lines.push({ id: "g", date: "2025-03-10", description: "Pasture rent", amount: 85000, kind: "payment" }, { id: "h", date: "2025-06-01", description: "Deposit", amount: 10000, kind: "deposit" });
  c.equipment[0].log.push({ date: "2025-04-02", text: "Belt", cost: 6000 });
  // In June 2026: 2025 counts through June only, so November's seed ($70) is left out
  const mid = Y.build(c, { year: "2026", today: "2026-06-15" });
  assert.deepStrictEqual([mid.before.year, mid.before.through, mid.before.whole, mid.before.span], ["2025", 6, false, "January to June 2025"]);
  assert.deepStrictEqual(mid.before.rows.map(r => [r.key, r.now, r.then, r.diff]), [["out", 131275, 85000, 46275], ["in", 35000, 10000, 25000], ["service", 41275, 6000, 35275]]);
  // Looking back at 2026 from 2027: the whole of both years
  const whole = Y.build(c, { year: "2026", today: "2027-02-01" });
  assert.deepStrictEqual([whole.before.whole, whole.before.span], [true, "2025"]);
  assert.deepStrictEqual(whole.before.rows.map(r => [r.key, r.now, r.then]), [["out", 149915, 92000], ["in", 35000, 10000], ["service", 41275, 6000]]);
  assert.strictEqual(whole.before.months[2].out, 85000);
  assert.strictEqual(whole.peak, 90000);
  assert.match(Y.text(whole), /Against 2025:\n  - Paid out: \$1,499\.15, was \$920\.00 \(\+\$579\.15\)\n  - Money in: \$350\.00, was \$100\.00 \(\+\$250\.00\)\n  - Service and repairs: \$412\.75, was \$60\.00/);
  // Nothing before it: no comparison, and the page is as it was. A year with nothing in it compares nothing.
  assert.strictEqual(Y.build(c, { year: "2025", today: "2027-02-01" }).before, null);
  assert.strictEqual(Y.build(c, { year: "2024", today: "2027-02-01" }).before, null);
  assert.strictEqual(Y.build(matter(), { year: "2026", today: "2026-12-23" }).before.rows[0].then, 7000);   // the fixture's one 2025 line
});
