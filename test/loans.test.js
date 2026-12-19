const test = require("node:test");
const assert = require("node:assert");
const L = require("../modules/loans");
const DR = require("../modules/deadline-rules");

test("add, update, pay and remove a loan", () => {
  const c = {};
  assert.ok(L.add(c, {}).error);
  assert.ok(L.add(c, { lender: "x", nextDue: "soon" }).error);
  const { loan } = L.add(c, { kind: "operating", lender: "Farm Credit", number: "4455667788", balance: "120,000", rate: "7.25%", payment: 2500, every: 1, nextDue: "2026-12-25", maturity: "2027-03-01" });
  assert.strictEqual(loan.id, "LN1");
  assert.strictEqual(loan.balance, 12000000);
  assert.strictEqual(loan.rate, 7.25);
  L.paid(c, "LN1", { on: "2026-12-20", balance: 118000 });
  assert.strictEqual(loan.nextDue, "2027-01-25");
  assert.strictEqual(loan.balance, 11800000);
  assert.deepStrictEqual(loan.paid, [{ on: "2026-12-20", amount: 250000 }]);
  assert.ok(L.update(c, "LN1", { lender: "" }).error);
  assert.strictEqual(L.update(c, "LN1", { collateral: "2026 crop" }).loan.collateral, "2026 crop");
  assert.strictEqual(L.add(c, { lender: "Bank" }).loan.id, "LN2");
  assert.ok(L.remove(c, "LN2").ok);
});

test("payments left: no interest, with interest, and never", () => {
  assert.strictEqual(L.paymentsLeft({ balance: 100000, payment: 25000, every: 1, rate: 0 }), 4);
  assert.strictEqual(L.paymentsLeft({ balance: 1000000, payment: 100000, every: 1, rate: 12 }), 11);
  assert.strictEqual(L.paymentsLeft({ balance: 1000000, payment: 5000, every: 1, rate: 12 }), Infinity);
  assert.strictEqual(L.paymentsLeft({ balance: 0, payment: 5000, every: 1 }), null);
});

test("warnings, reports and deadlines", () => {
  const c = {};
  L.add(c, { kind: "line", lender: "Ag Bank", balance: 50000, balanceAsOf: "2026-01-01", payment: 100, rate: 9, nextDue: "2026-12-10", maturity: "2027-04-01" });
  const r = L.addReport(c, "LN1", { what: "Yearly financial statement", due: "2027-01-05", every: 12 }).report;
  assert.ok(L.addReport(c, "LN1", { what: "", due: "2027-01-01" }).error);
  const w = L.warnings(c, { today: "2026-12-19" }).join(" | ");
  assert.match(w, /add the note/);
  assert.match(w, /due 2026-12-10 isn't marked paid/);
  assert.match(w, /comes due in full 2027-04-01\. Ask the lender about renewing/);
  assert.match(w, /balance is from 2026-01-01/);
  assert.match(w, /doesn't cover the interest/);
  assert.match(w, /Yearly financial statement due 2027-01-05/);
  const d = L.deadlineEntries(c, { today: "2026-12-19" });
  assert.deepStrictEqual(d.map(x => x.id), ["ln-pay-LN1", "ln-mature-LN1", "ln-rep-LN1R1"]);
  assert.ok(DR.list(c, { now: new Date("2026-12-19T12:00:00Z") }).some(x => x.id === "ln-rep-LN1R1"), "feeds the deadline list");
  L.reportSent(c, "LN1", r.id);
  assert.strictEqual(r.due, "2028-01-05");
});

test("summary masks the number unless full", () => {
  const c = {};
  L.add(c, { kind: "mortgage", lender: "Home Bank", number: "99887766", balance: 200000, payment: 1500, every: 1 });
  const h = L.summaryHtml(c);
  assert.match(h, /…7766/);
  assert.doesNotMatch(h, /99887766/);
  assert.match(L.summaryHtml(c, { full: true }), /99887766/);
  assert.match(L.summaryText(c, { today: "2026-12-19" }), /1 loan, \$200,000\.00 owed, about \$1,500\.00 a month/);
});
