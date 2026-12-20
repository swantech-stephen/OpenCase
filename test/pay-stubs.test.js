const test = require("node:test");
const assert = require("node:assert");
const PayStubs = require("../modules/pay-stubs");
const WageClaim = require("../modules/wage-claim");

const STUB = `ACME FARMS LLC
Earnings Statement
Employer: Acme Farms LLC
Pay Period: 03/01/2026 - 03/14/2026
Pay Date: 03/20/2026
Earnings        Hours   Rate    Current   YTD
Regular         80.00   15.00   1,200.00  4,800.00
Overtime        4.00    22.50   90.00     90.00
Gross Pay                       $1,290.00
Federal Income Tax              120.00
Social Security                 79.98
Net Pay                         $1,021.40`;

test("reads a pay stub's text", () => {
  assert.ok(PayStubs.looksLikeStub(STUB));
  assert.ok(!PayStubs.looksLikeStub("Dear tenant, the rent is due on the first."));
  const r = PayStubs.readText(STUB);
  assert.deepStrictEqual(r, { periodStart: "2026-03-01", periodEnd: "2026-03-14", payDate: "2026-03-20", hoursRegular: 80, rate: 1500, hoursOvertime: 4, overtimeRate: 2250, gross: 129000, net: 102140, employer: "Acme Farms LLC" });
  const r2 = PayStubs.readText("Period Beginning: Mar 2, 2026\nPeriod Ending: Mar 8, 2026\nRegular Hours: 40\nHourly Rate: $12.00\nGross Pay: 480.00\nNet Pay: 410.12");
  assert.strictEqual(r2.periodStart, "2026-03-02"); assert.strictEqual(r2.periodEnd, "2026-03-08");
  assert.strictEqual(r2.hoursRegular, 40); assert.strictEqual(r2.rate, 1200); assert.strictEqual(r2.gross, 48000);
  assert.strictEqual(PayStubs.isoDate("2/30/2026"), "");
  assert.strictEqual(PayStubs.isoDate("3/1/26"), "2026-03-01");
});

test("model replies are checked like typed ones", () => {
  const r = PayStubs.fromModel({ periodStart: "2026-03-01", periodEnd: "March 14, 2026", hoursRegular: 80, rate: 15, gross: "1,290.00", net: "", employer: " Acme " });
  assert.deepStrictEqual(r, { periodStart: "2026-03-01", periodEnd: "2026-03-14", hoursRegular: 80, rate: 1500, gross: 129000, employer: "Acme" });
  assert.match(PayStubs.messages("x")[0].content, /never work out or guess/);
});

test("add, fix, confirm; a confirmed stub isn't overwritten by a re-read", () => {
  const c = {};
  const a = PayStubs.add(c, { exhibitUid: "u1", readBy: "model", ...PayStubs.readText(STUB) });
  assert.strictEqual(a.stub.id, "S1"); assert.strictEqual(a.stub.status, "read");
  assert.match(PayStubs.update(c, "S1", { gross: "abc" }).error, /Amounts/);
  assert.strictEqual(PayStubs.update(c, "S1", { gross: "1,300.00" }).stub.gross, 130000);
  assert.strictEqual(c.payStubs.stubs[0].readBy, "person");
  assert.ok(PayStubs.confirm(c, "S1").stub.status === "confirmed");
  assert.ok(PayStubs.add(c, { exhibitUid: "u1", gross: 1 }).kept);
  assert.strictEqual(c.payStubs.stubs[0].gross, 130000);
  PayStubs.add(c, { exhibitUid: "u2" });
  assert.match(PayStubs.confirm(c, "S2").error, /pay period/);
  assert.match(PayStubs.update(c, "S2", { periodStart: "2026-03-10", periodEnd: "2026-03-01" }).error, /ends before/);
  assert.ok(PayStubs.remove(c, "S2"));
  assert.match(PayStubs.line(c.payStubs.stubs[0]), /S1: 2026-03-01 to 2026-03-14, 80 regular hours, 4 overtime hours, \$15\.00\/hr, gross \$1,300\.00 \(confirmed\)/);
});

test("a two-week stub splits over its workweeks and lines up with the hours worked", () => {
  const c = {};
  PayStubs.add(c, { exhibitUid: "u1", ...PayStubs.readText(STUB) });
  PayStubs.confirm(c, "S1");
  // 2026-03-01 is a Sunday: weeks start Sunday (0) -> two full weeks
  const w = PayStubs.weeksOf(c.payStubs.stubs[0], 0);
  assert.deepStrictEqual(w.map(x => [x.weekOf, x.days, x.paidHours, x.gross]), [["2026-03-01", 7, 42, 64500], ["2026-03-08", 7, 42, 64500]]);
  // Weeks starting Monday: the 1st is in the week of Feb 23, the 9th-14th in the week of Mar 9
  const m = PayStubs.weeksOf(c.payStubs.stubs[0], 1);
  assert.deepStrictEqual(m.map(x => [x.weekOf, x.days]), [["2026-02-23", 1], ["2026-03-02", 7], ["2026-03-09", 6]]);
  assert.strictEqual(m.reduce((t, x) => t + x.gross, 0), 129000);
  const rows = PayStubs.compare(c, { worked: [{ weekOf: "2026-03-01", hours: 52 }, { weekOf: "2026-03-08", hours: 41 }, { weekOf: "2026-03-15", hours: 45 }] });
  assert.deepStrictEqual(rows.map(r => [r.weekOf, r.worked, r.paidHours, r.gap]), [["2026-03-01", 52, 42, 10], ["2026-03-08", 41, 42, -1], ["2026-03-15", 45, null, null]]);
  assert.deepStrictEqual(PayStubs.shortWeeks(c, { worked: [{ weekOf: "2026-03-01", hours: 52 }] }).map(r => r.weekOf), ["2026-03-01"]);
  // Not-confirmed stubs are left out unless asked
  PayStubs.add(c, { exhibitUid: "u2", periodStart: "2026-03-15", periodEnd: "2026-03-21", gross: "500" });
  assert.strictEqual(PayStubs.compare(c).length, 2);
  assert.strictEqual(PayStubs.compare(c, { includeRead: true }).length, 3);
});

test("fills Unpaid wages: worked hours from the log, paid and rate from the stubs", () => {
  const c = {};
  PayStubs.add(c, { exhibitUid: "u1", ...PayStubs.readText(STUB) });
  PayStubs.confirm(c, "S1");
  WageClaim.addWeek(c, { weekOf: "2026-03-08", hours: 44, paid: "0" });
  const r = PayStubs.apply(c, WageClaim, { worked: [{ weekOf: "2026-03-01", hours: 52 }] });
  assert.deepStrictEqual(r.errors, []);
  assert.deepStrictEqual(r.weeks.map(w => [w.weekOf, w.hours, w.paid, w.hoursFrom]), [["2026-03-01", 52, 64500, "work log"], ["2026-03-08", 44, 64500, "unpaid wages"]]);
  assert.deepStrictEqual(c.wageClaim.weeks.map(w => [w.weekOf, w.hours, w.paid, w.rate]), [["2026-03-01", 52, 64500, 1500], ["2026-03-08", 44, 64500, 1500]]);
});
