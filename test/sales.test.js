// Sales log (#1320): what sold at the counter, day by day.
const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/sales");
const TaxPacket = require("../modules/tax-packet");
const Overview = require("../modules/records-overview");
const Apps = require("../modules/companion-apps");

const filled = () => {
  const cd = {};
  S.add(cd, { on: "2026-07-07", item: "Eggs", qty: 2, price: "5", unit: "dozen" });
  S.add(cd, { on: "2026-07-07", item: "Honey", qty: 1, price: "$9.50", unit: "jar", paid: "card" });
  S.add(cd, { on: "2026-07-08", item: "eggs", qty: "3", price: 5.5, unit: "dozen", note: "  regular  customer " });
  S.add(cd, { on: "2026-06-30", item: "Tomatoes", qty: "1.5", price: "4", unit: "lb", paid: "other" });
  return cd;
};

test("adding a sale checks the item, the day, how many and the price", () => {
  const cd = {};
  assert.match(S.add(cd, { item: " ", price: "5" }).error, /what was sold/);
  assert.match(S.add(cd, { item: "Eggs", price: "five" }).error, /price for one/);
  assert.match(S.add(cd, { item: "Eggs" }).error, /price for one/);
  assert.match(S.add(cd, { item: "Eggs", price: "5", qty: "0" }).error, /above 0/);
  assert.match(S.add(cd, { item: "Eggs", price: "5", qty: "lots" }).error, /above 0/);
  assert.match(S.add(cd, { item: "Eggs", price: "5", on: "2026-02-30" }).error, /day of the sale/);
  assert.strictEqual(cd.sales, undefined, "a refused sale leaves the matter as it was");
  const r = S.add(cd, { item: "  Eggs ", price: "1,200.5", on: "2026-07-07", paid: "cheque", by: "robot" });
  assert.deepStrictEqual(r.entry, { id: "SL1", on: "2026-07-07", item: "Eggs", qty: 1, cents: 120050, unit: "", paid: "cash", note: "", by: "you" });
  assert.strictEqual(S.add(cd, { item: "Free sample", price: "0", on: "2026-07-07" }).entry.cents, 0);
  assert.deepStrictEqual(S.read({ sales: { entries: [null, { id: "SL1" }, { id: "SL2", on: "2026-07-07", item: "Eggs" }] } }).map(e => e.id), ["SL2"]);
  assert.deepStrictEqual(S.read(null), []);
});

test("totals by day, month and item", () => {
  const cd = filled();
  assert.deepStrictEqual(S.list(cd).map(e => [e.id, e.total]), [["SL3", 1650], ["SL2", 950], ["SL1", 1000], ["SL4", 600]]);
  assert.deepStrictEqual(S.byDay(cd), [
    { on: "2026-07-08", sales: 1, total: 1650, cash: 1650, card: 0, other: 0 },
    { on: "2026-07-07", sales: 2, total: 1950, cash: 1000, card: 950, other: 0 },
    { on: "2026-06-30", sales: 1, total: 600, cash: 0, card: 0, other: 600 }
  ]);
  assert.deepStrictEqual(S.byMonth(cd).map(m => [m.month, m.total]), [["2026-07", 3600], ["2026-06", 600]]);
  // the same item in another capitalisation counts once, under the name first written
  assert.deepStrictEqual(S.byItem(cd), [
    { item: "Eggs", qty: 5, total: 2650, sales: 2 },
    { item: "Honey", qty: 1, total: 950, sales: 1 },
    { item: "Tomatoes", qty: 1.5, total: 600, sales: 1 }
  ]);
  assert.deepStrictEqual(S.totals(cd, { from: "2026-07-01", to: "2026-07-31" }), { sales: 3, total: 3600, cash: 2650, card: 950, other: 0 });
  assert.strictEqual(S.list(cd, { item: "EGGS" }).length, 2);
  assert.deepStrictEqual(S.years(cd), ["2026"]);
});

test("changing and removing a sale", () => {
  const cd = filled();
  assert.match(S.edit(cd, "SL9", { qty: 2 }).error, /No sale SL9/);
  assert.match(S.edit(cd, "SL1", { qty: "none" }).error, /above 0/);
  assert.strictEqual(S.edit(cd, "SL1", { qty: 4 }).entry.cents, 500, "the price stays when only how many changes");
  assert.strictEqual(S.edit(cd, "SL1", { price: "6" }).entry.cents, 600);
  assert.strictEqual(S.list(cd).find(e => e.id === "SL1").total, 2400);
  assert.deepStrictEqual(S.remove(cd, "SL1"), { ok: true });
  assert.match(S.remove(cd, "SL1").error, /No sale SL1/);
  assert.strictEqual(S.add(cd, { item: "Jam", price: "7", on: "2026-07-09" }).entry.id, "SL5", "an id is never used twice");
});

test("the CSV is oldest first and safe to open in a spreadsheet", () => {
  const cd = filled();
  S.add(cd, { on: "2026-07-09", item: "=HYPERLINK(\"x\")", price: "1", note: "a, b" });
  const rows = S.csv(cd).trimEnd().split("\r\n");
  assert.strictEqual(rows[0], "Date,Item,How many,Unit,Price for one,Total,Paid by,Note,Entered");
  assert.strictEqual(rows[1], "2026-06-30,Tomatoes,1.5,lb,4.00,6.00,Other,,On the computer");
  assert.strictEqual(rows[3], "2026-07-07,Honey,1,jar,9.50,9.50,Card,,On the computer");
  assert.strictEqual(rows[4], "2026-07-08,eggs,3,dozen,5.50,16.50,Cash,regular customer,On the computer");
  assert.strictEqual(rows[5], "2026-07-09,\"'=HYPERLINK(\"\"x\"\")\",1,,1.00,1.00,Cash,\"a, b\",On the computer");
  assert.strictEqual(S.csv(cd, { year: "2025" }).trimEnd().split("\r\n").length, 1);
});

test("a sale tapped on the Stand board phone app", () => {
  const sent = Apps.cleanItem("stand", { kind: "sale", title: "Sold 2 × Eggs: $10.00", meta: { item: "Eggs", qty: 2, price: "5.00", unit: "dozen", paid: "card", on: "2026-07-07", extra: "x" }, at: "2026-07-07T09:15" });
  assert.deepStrictEqual(sent.item.meta, { item: "Eggs", price: "5.00", unit: "dozen", qty: 2, paid: "card", on: "2026-07-07" });
  const cd = {};
  const r = S.add(cd, S.fromPhone(sent.item));
  assert.deepStrictEqual(r.entry, { id: "SL1", on: "2026-07-07", item: "Eggs", qty: 2, cents: 500, unit: "dozen", paid: "card", note: "", by: "phone" });
  // with no day of its own, the day it was saved on the phone
  assert.strictEqual(S.fromPhone({ at: "2026-07-08T18:00", meta: { item: "Eggs", price: "5", on: "soon" } }).on, "2026-07-08");
  assert.match(S.add(cd, S.fromPhone({ meta: { item: "Eggs", price: "5" } })).error, /day of the sale/);
});

test("the assistant's reading, the year's packet and the records overview", () => {
  const cd = filled();
  const a = S.forAgent(cd, { today: "2026-07-08" });
  assert.strictEqual(a.sales, 4);
  assert.deepStrictEqual(a.today, { sales: 1, total: 1650, cash: 1650, card: 0, other: 0 });
  assert.strictEqual(a.thisMonth.total, 3600);
  assert.deepStrictEqual(a.items[0], { item: "Eggs", qty: 5, total: "$26.50" });
  assert.deepStrictEqual(S.forAgent({}), { sales: 0, note: "No sales recorded yet." });

  assert.deepStrictEqual(TaxPacket.years(cd), ["2026"]);
  const p = TaxPacket.build(cd, "2026");
  assert.strictEqual(p.counter.total, 4200);
  assert.deepStrictEqual(p.counter.months.map(m => m.month), ["2026-06", "2026-07"]);
  assert.ok(p.files.some(f => f.name === "counter-sales-2026.csv" && f.text.includes("Tomatoes")));
  assert.match(TaxPacket.coverHtml(p), /Counter sales.*4 sales recorded in the sales log: <strong>\$42\.00<\/strong> \(cash \$26\.50, card \$9\.50, other \$6\.00\)/s);
  assert.ok(!TaxPacket.build({}, "2026").files.some(f => f.name.startsWith("counter-sales")));

  const row = Overview.overview(cd).find(r => r.id === "counter-sales");
  assert.strictEqual(row.count, 4);
  assert.strictEqual(row.open, "openSalesLog");
});
