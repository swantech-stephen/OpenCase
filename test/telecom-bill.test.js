// Phone, internet or cable bill dispute (#1001)
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../modules/telecom-bill");

const base = () => { const c = {}; T.set(c, { provider: "NetCo", account: "998", promised: "50", promisedUntil: "2027-06-30", payment: "credit" }); return c; };

test("set and add validate", () => {
  const c = base();
  assert.equal(T.read(c).promised, 5000);
  assert.match(T.set(c, { service: "radio" }).error, /internet, mobile/);
  assert.match(T.addBill(c, { month: "Oct", billed: "5" }).error, /YYYY-MM/);
  assert.match(T.addBill(c, { month: "2026-10" }).error, /amount billed/);
  T.addBill(c, { month: "2026-10", billed: "80" });
  assert.match(T.addBill(c, { month: "2026-10", billed: "80" }).error, /already a bill/);
  assert.match(T.addEquipment(c, {}).error, /equipment/);
  assert.match(T.addOutage(c, { from: "2026-10-05", to: "2026-10-01" }).error, /on or after/);
  assert.match(T.addCall(c, { date: "2026-10-01" }).error, /what they said/);
  assert.match(T.remove(c, "X1").error, /No item/);
});

test("overcharge: promo, after cancelling, equipment fees, outages, card window", () => {
  const c = base(); T.set(c, { canceledOn: "2026-11-15" });
  T.addBill(c, { month: "2026-09", billed: "50" });
  T.addBill(c, { month: "2026-10", billed: "80", statementOn: "2026-10-20" });
  T.addBill(c, { month: "2026-12", billed: "80", statementOn: "2026-12-20" });
  T.addEquipment(c, { what: "Modem", returnedOn: "2026-11-20", fee: "120" });
  T.addEquipment(c, { what: "Box", fee: "100" });
  T.addOutage(c, { from: "2026-10-01", to: "2026-10-03" });
  T.addOutage(c, { from: "2026-10-09" });
  const A = T.analysis(c, { today: "2026-11-01" });
  assert.deepEqual(A.lines.map(x => [x.month, x.over, x.why]), [["2026-10", 3000, "above the promised price"], ["2026-12", 8000, "after cancelling"]]);
  assert.deepEqual(A.fees, [{ id: "Q1", over: 12000 }]);
  assert.equal(A.outageDays, 4); assert.equal(A.outageCredit, 667);
  assert.equal(A.total, 3000 + 8000 + 12000 + 667);
  assert.equal(A.cardWindow.closes, "2026-12-19");
  assert.equal(T.analysis(c, { today: "2026-12-22" }).cardWindow.closes, "2027-02-18");
  T.markCredited(c, "O1"); T.markCredited(c, "O2");
  assert.equal(T.analysis(c).outageDays, 0);
  T.set(c, { promisedUntil: "2026-09-30", canceledOn: "" });
  assert.deepEqual(T.analysis(c).lines, []);
});

test("warnings", () => {
  const c = base(); T.addBill(c, { month: "2026-10", billed: "80", statementOn: "2026-10-20" });
  let w = T.warnings(c, { today: "2026-11-01" }).join("\n");
  assert.match(w, /Overcharged \$30\.00 on 1 bill/); assert.match(w, /window closes 2026-12-19/); assert.match(w, /Dispute it with the provider in writing/);
  T.set(c, { disputedOn: "2026-10-25" });
  w = T.warnings(c, { today: "2026-12-01" }).join("\n");
  assert.match(w, /fcc\.gov\/complaints/); assert.doesNotMatch(w, /Dispute it with the provider in writing first/);
  assert.equal(T.warnings({}).at(-1), "Information, not legal advice.");
});

test("drafts", () => {
  const c = base(); T.set(c, { provider: "<NetCo>", promiseSource: "chat" });
  T.addBill(c, { month: "2026-10", billed: "80", statementOn: "2026-10-20" });
  T.addEquipment(c, { what: "Modem", returnedOn: "2026-11-20", tracking: "1Z9", fee: "120" });
  T.addCall(c, { date: "2026-10-22", rep: "Sam", ref: "A77", said: "Promised a credit" });
  const d = T.disputeHtml(c, { today: "2026-11-01" });
  assert.match(d, /&lt;NetCo&gt;/); assert.doesNotMatch(d, /<NetCo>/);
  assert.match(d, /\$50\.00 a month \(online chat\) through June 30, 2027/);
  assert.match(d, /2026-10 bill: \$30\.00 above the promised price/); assert.match(d, /tracking 1Z9/); assert.match(d, /reference A77/);
  assert.match(d, /credit \$150\.00/);
  assert.match(T.fccHtml(c, { today: "2026-11-01" }), /Amount in dispute: \$150\.00/);
  assert.match(T.cardHtml(c, { today: "2026-11-01" }), /October 20, 2026/);
});

test("deadline entries", () => {
  const c = base(); T.addBill(c, { month: "2099-10", billed: "80", statementOn: "2099-10-20" }); T.set(c, { promisedUntil: "", disputedOn: "2099-10-25" });
  assert.deepEqual(T.deadlineEntries(c).map(d => [d.id, d.due]), [["tel-reply", "2099-11-24"], ["tel-card", "2099-12-19"]]);
  T.set(c, { payment: "other" });
  assert.deepEqual(T.deadlineEntries(c).map(d => d.id), ["tel-reply"]);
});
