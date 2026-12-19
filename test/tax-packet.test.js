// Tax-time packet (#1117)
const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/tax-packet");
const Payments = require("../modules/payments");
const Expenses = require("../modules/expenses");
const Equipment = require("../modules/equipment");
const VehicleLog = require("../modules/vehicle-log");
const PayrollRecords = require("../modules/payroll-records");
const FarmPrograms = require("../modules/farm-programs");
const FarmMarketing = require("../modules/farm-marketing");
const InsurancePolicies = require("../modules/insurance-policies");

function sample() {
  const c = {};
  Payments.add(c, [
    { date: "2026-03-01", description: "Feed store", amount: 12000, kind: "payment" },
    { date: "2026-03-05", description: "Hog sale deposit", amount: 500000, kind: "deposit" },
    { date: "2026-04-01", description: "Mystery", amount: 2500, kind: "payment" },
    { date: "2025-12-31", description: "Last year", amount: 999, kind: "payment" }
  ]);
  Expenses.setCategory(c, Payments.state(c).lines[0].id, "Feed");
  const truck = Equipment.add(c, { name: "Truck", kind: "vehicle", bought: "2026-02-01", price: 30000 }).item;
  Equipment.add(c, { name: "Old baler", kind: "machinery", bought: "2026-05-01" });
  Equipment.logEntry(c, truck.id, { date: "2026-06-01", what: "repair", text: "Brakes", cost: 450 });
  VehicleLog.addTrip(c, { vehicleId: truck.id, on: "2026-07-01", miles: 30, business: true, purpose: "Feed run" });
  VehicleLog.addTrip(c, { vehicleId: truck.id, on: "2026-07-02", miles: 10 });
  const w = PayrollRecords.addWorker(c, { name: "Sam", payType: "hourly", rate: 15 }).worker;
  PayrollRecords.addPeriod(c, w.id, { from: "2026-01-01", to: "2026-01-14", gross: 1200, deductions: 150, paidOn: "2026-01-15" });
  const g = FarmPrograms.addProgram(c, { name: "EQIP contract" }).program;
  FarmPrograms.addPayment(c, g.id, { on: "2026-09-01", amount: 2000 });
  const k = FarmMarketing.addContract(c, { buyer: "Co-op", commodity: "Corn" }).contract;
  FarmMarketing.addSettlement(c, k.id, { on: "2026-10-01", gross: 10000, discounts: 120 });
  InsurancePolicies.add(c, { kind: "farm", carrier: "Acme", premium: 2400 });
  return c;
}

test("years lists every year with a record", () => {
  assert.deepStrictEqual(T.years(sample()), ["2026", "2025"]);
});

test("build totals each area for the year and lists what's missing", () => {
  const c = sample(), before = JSON.stringify(c), p = T.build(c, 2026);
  assert.strictEqual(p.money.income, 500000);
  assert.strictEqual(p.money.expenses, 14500);
  assert.strictEqual(p.money.unsorted.count, 1);
  assert.deepStrictEqual(p.mileage.rows[0], { vehicle: "Truck", trips: 2, miles: 40, business: 30, personal: 10 });
  assert.strictEqual(p.payroll.rows[0].gross, 120000);
  assert.strictEqual(p.payroll.rows[0].noStub, 1);
  assert.strictEqual(p.equipment.bought.length, 2);
  assert.strictEqual(p.equipment.upkeepTotal, 45000);
  assert.strictEqual(p.programs.total, 200000);
  assert.strictEqual(p.sales.gross - p.sales.discounts, 988000);
  assert.ok(p.missing.some(m => /no category/.test(m)));
  assert.ok(p.missing.some(m => /no pay stub/.test(m)));
  assert.ok(p.missing.some(m => /no price/.test(m)));
  assert.ok(p.missing.some(m => /no paid date/.test(m)));
  assert.deepStrictEqual(p.files.map(f => f.name), ["expenses-2026.csv", "mileage-2026.csv", "payroll-2026.csv", "equipment-2026.csv", "program-payments-2026.csv", "sales-2026.csv", "insurance-2026.csv"]);
  assert.match(p.files.find(f => f.name === "payroll-2026.csv").text, /Sam,2026-01-01,2026-01-14,2026-01-15,1200.00,150.00,1050.00,no/);
  assert.strictEqual(JSON.stringify(c), before, "doesn't change the case");
});

test("farm: false leaves out program payments and sales; a bad year is an error", () => {
  const p = T.build(sample(), "2026", { farm: false });
  assert.ok(!p.programs && !p.sales);
  assert.ok(T.build(sample(), "26").error);
});

test("cover page and summary say records, not tax advice", () => {
  const p = T.build(sample(), 2026), h = T.coverHtml(p, { owner: "A & B Farm" });
  assert.match(h, /Records for 2026: A &amp; B Farm/);
  assert.match(h, /Feed: \$120\.00/);
  assert.match(h, /Truck: 40 miles in 2 trips/);
  assert.match(h, /not tax advice/);
  assert.match(T.summaryText(p), /^2026: money in \$5,000\.00, out \$145\.00; 40 miles logged/);
  const empty = T.build({}, 2026);
  assert.deepStrictEqual(empty.files, []);
  assert.match(T.coverHtml(empty), /None for this year/);
});
