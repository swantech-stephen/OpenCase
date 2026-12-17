const test = require("node:test");
const assert = require("node:assert");
const U = require("../modules/unpaid-invoice");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and the account: oldest first, named payments, late fees", () => {
  const c = {};
  assert.ok(U.set(c, { agreement: "handshake" }).error);
  assert.ok(U.set(c, { lateFeePct: "50" }).error);
  assert.ok(U.addInvoice(c, { amount: "" }).error);
  assert.ok(U.addPayment(c, { amount: "10", invoiceId: "nope" }).error);
  assert.ok(U.addProof(c, {}).error);
  U.set(c, { lateFeePct: "1.5" });
  const a = U.addInvoice(c, { number: "101", date: "2099-01-01", amount: "1,000" }).invoice;
  const b = U.addInvoice(c, { number: "102", date: "2099-02-01", amount: "500", dueOn: "2099-02-15" }).invoice;
  U.addPayment(c, { amount: "300" });
  U.addPayment(c, { amount: "100", invoiceId: b.id });
  const acc = U.account(c, { today: "2099-04-01" });
  const r = id => acc.rows.find(x => x.id === id);
  assert.deepStrictEqual([r(a.id).due, r(a.id).balance, r(a.id).daysLate, r(a.id).lateFee], ["2099-01-31", 70000, 60, 2100]);
  assert.deepStrictEqual([r(b.id).balance, r(b.id).daysLate, r(b.id).lateFee], [40000, 45, 600]);
  assert.deepStrictEqual([acc.billed, acc.paid, acc.balance, acc.fees, acc.total], [150000, 40000, 110000, 2700, 112700]);
  U.remove(c, "invoices", b.id);
  assert.strictEqual(U.read(c).payments.find(p => p.amount === 10000).invoiceId, "");
});

test("freelance laws, time limit and warnings", () => {
  const c = {};
  U.set(c, { state: "NY", freelancer: true, agreement: "email" });
  U.addInvoice(c, { date: "2099-01-01", amount: "500" });
  assert.strictEqual(U.freelanceLaw(c).applies, false);
  U.addInvoice(c, { date: "2099-01-05", amount: "400" });
  assert.strictEqual(U.freelanceLaw(c).applies, true);
  assert.match(U.warnings(c, { today: "2099-03-01" }).join(" "), /Freelance Isn't Free Act/);
  const g = {};
  U.set(g, { state: "GA", agreement: "written" });
  U.addInvoice(g, { date: "2099-01-01", amount: "500" });
  assert.strictEqual(U.dates(g).limitBy, "2105-01-31");
  U.set(g, { agreement: "verbal" });
  assert.strictEqual(U.dates(g).limitBy, "2103-01-31");
  assert.strictEqual(U.freelanceLaw(g), null);
  assert.match(U.warnings(g).join(" "), /not legal advice/);
});

test("drafts and deadlines", () => {
  const c = {};
  U.set(c, { state: "GA", client: "Acme LLC", work: "a website", agreement: "written", demandSentOn: "2099-03-01", demandDays: "14" });
  U.addInvoice(c, { number: "7", date: "2099-01-01", amount: "2000" });
  U.addProof(c, { what: "approval email from Acme" });
  assert.match(U.statementHtml(c, { name: "Pat", today: "2099-03-01" }), /\$2,000\.00/);
  assert.match(U.demandHtml(c, { name: "Pat", today: "2099-03-01" }), /approval email from Acme/);
  assert.match(U.worksheetHtml(c, { name: "Pat", today: "2099-03-01" }), /Acme LLC/);
  const ids = DeadlineRules.list(c, { now: "2099-03-02" }).map(d => d.id);
  assert.ok(ids.includes("upi-limit") && ids.includes("upi-demand"));
  U.addPayment(c, { amount: "2000" });
  assert.ok(!DeadlineRules.list(c, { now: "2099-03-02" }).some(d => d.id.startsWith("upi-")));
});
