// This month (#1383): one month of a matter added up from what is kept
const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/month-review");
const DemoCases = require("../modules/demo-cases");
const DemoLivedIn = require("../modules/demo-lived-in");

const matter = () => ({
  payments: { lines: [
    { date: "2026-07-03", description: "Feed", amount: 5820, kind: "receipt", cite: "Exhibit 1, Pg 1" },
    { date: "2026-07-20", description: "Rent", amount: 90000, kind: "payment" },
    { date: "2026-07-22", description: "Egg route", amount: 12000, kind: "deposit" },
    { date: "2026-07-25", description: "Vet bill", amount: 30000, kind: "invoice" },
    { date: "2026-08-01", description: "Next month", amount: 100, kind: "payment" }
  ] },
  sales: { entries: [{ on: "2026-07-04", item: "Eggs", qty: 3, cents: 500 }, { on: "2026-07-04", item: "Corn", qty: 2.5, cents: 300 }, { on: "2026-06-30", item: "Eggs", qty: 1, cents: 500 }] },
  testify: [{ text: "Fence down by the creek #todo", createdAt: "2026-07-09T10:00:00.000Z" }, { text: "Old", createdAt: "2026-07-10T10:00:00.000Z", archived: true }],
  timeline: [{ date: "July 28, 2026", event: "Tractor serviced. #[Exhibit 2, Pg 1]" }, { date: "May 1, 2026", event: "Earlier" }, { date: "sometime", event: "Undated" }],
  equipment: [{ name: "Tractor", log: [{ date: "2026-07-28", text: "250-hour service", cost: 41275 }, { date: "2025-07-01", text: "Last year" }] }],
  renewals: [{ title: "Stall permit", due: "2026-07-15", done: true }, { title: "Truck tag", due: "2026-07-30" }, { title: "Policy", due: "2026-08-12" }, { title: "Done next month", due: "2026-08-20", done: true }]
});

test("a month is added up from money, sales, notes, events, service and dates", () => {
  const r = M.build(matter(), { month: "2026-07", today: "2026-08-02" });
  assert.strictEqual(r.label, "July 2026");
  assert.deepStrictEqual([r.prev, r.next, r.nextLabel], ["2026-06", "2026-08", "August 2026"]);
  assert.deepStrictEqual({ out: r.money.out, in: r.money.in, billed: r.money.billed, lines: r.money.lines }, { out: 95820, in: 12000, billed: 30000, lines: 4 });
  assert.deepStrictEqual(r.money.biggest.map(b => b.description), ["Rent", "Feed"]);
  assert.deepStrictEqual(r.sales, { count: 2, total: 2250 });
  assert.deepStrictEqual(r.notes, { count: 1, first: ["Fence down by the creek"] });
  assert.deepStrictEqual(r.events, [{ date: "2026-07-28", text: "Tractor serviced." }]);
  assert.deepStrictEqual(r.service, [{ date: "2026-07-28", item: "Tractor", what: "250-hour service", cost: 41275 }]);
  assert.deepStrictEqual(r.passed.map(p => [p.title, p.done, p.past]), [["Stall permit", true, false], ["Truck tag", false, true]]);
  assert.deepStrictEqual(r.coming.map(p => p.title), ["Policy"]);
  assert.strictEqual(r.empty, false);
});

test("the month defaults to today's, an empty month says so, and December rolls into January", () => {
  const r = M.build(matter(), { today: "2026-12-05" });
  assert.strictEqual(r.month, "2026-12");
  assert.strictEqual(r.empty, true);
  assert.strictEqual(r.next, "2027-01");
  assert.strictEqual(M.shift("2026-01", -1), "2025-12");
  assert.match(M.text(r), /Nothing was kept for this month\./);
  assert.match(M.text(r), /Nothing is due in January 2027\./);
  assert.strictEqual(M.build(null, { month: "junk", today: "2026-03-09" }).month, "2026-03");
  assert.strictEqual(M.build({}, { today: "2026-03-09" }).empty, true);
});

test("months lists the months with anything in them, newest first, with the current one", () => {
  assert.deepStrictEqual(M.months(matter(), { today: "2026-09-10" }), ["2026-09", "2026-08", "2026-07", "2026-06", "2026-05", "2025-07"]);
  assert.deepStrictEqual(M.months({}, { today: "2026-09-10" }), ["2026-09"]);
});

test("the text gives the numbers and does not change the matter", () => {
  const c = matter(), before = JSON.stringify(c);
  const t = M.text(M.build(c, { month: "2026-07", today: "2026-08-02" }));
  assert.match(t, /Money: \$958\.20 paid out, \$120\.00 deposited, \$300\.00 billed \(4 lines\)\./);
  assert.match(t, /Jul 20: Rent, \$900\.00/);
  assert.match(t, /Sales: 2, \$22\.50 in all\./);
  assert.match(t, /Jul 30: Truck tag \(past, not marked done\)/);
  assert.match(t, /Coming in August 2026:\n  - Aug 12: Policy/);
  assert.strictEqual(JSON.stringify(c), before);
});

test("dates are read however they were written", () => {
  assert.strictEqual(M.isoOf("May 17, 2026"), "2026-05-17");
  assert.strictEqual(M.isoOf("Sept. 3 2026"), "2026-09-03");
  assert.strictEqual(M.isoOf("2026-05-17T10:00:00Z"), "2026-05-17");
  assert.strictEqual(M.isoOf("5/7/2026"), "2026-05-07");
  assert.strictEqual(M.isoOf("someday"), "");
  assert.strictEqual(M.money(-1234567), "-$12,345.67");
});

test("the farm demo has a filled month", () => {
  const c = DemoCases.fresh(DemoCases.DEMO_CASES.farm.data);
  DemoLivedIn.furnish(c);
  const filled = M.months(c).map(m => M.build(c, { month: m })).filter(r => !r.empty);
  assert.ok(filled.length >= 3);
  assert.ok(filled.some(r => r.sales.count && r.money.lines));
});
