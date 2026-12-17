const test = require("node:test");
const assert = require("node:assert");
const B = require("../modules/billing-dispute");
const DeadlineRules = require("../modules/deadline-rules");

test("add and validate", () => {
  const c = {};
  assert.match(B.add(c, { amount: 5 }).error, /merchant/);
  assert.match(B.add(c, { merchant: "Shop" }).error, /amount/);
  assert.match(B.add(c, { merchant: "Shop", amount: 5, account: "cash" }).error, /credit or debit/);
  assert.equal(B.list(c).length, 0);
  const x = B.add(c, { merchant: "Gadget Co", amount: "$249.99", last4: "4111 1111 1111 1234", statementOn: "2026-03-05" }).charge;
  assert.equal(x.id, "C1");
  assert.equal(x.amount, 24999);
  assert.equal(x.last4, "1234");
  assert.match(B.addContact(c, "C1", { on: "x" }).error, /YYYY/);
});

test("credit: 60-day notice, ack 30, resolve 90", () => {
  const c = {};
  B.add(c, { merchant: "Gadget Co", amount: 100, statementOn: "2026-03-05" });
  let s = B.status(B.find(c, "C1"));
  assert.equal(s.noticeDue, "2026-05-04");
  B.update(c, "C1", { noticeSentOn: "2026-03-20" });
  s = B.status(B.find(c, "C1"));
  assert.deepEqual([s.ackBy, s.resolveBy, s.late], ["2026-04-19", "2026-06-18", false]);
  B.update(c, "C1", { noticeSentOn: "2026-05-10" });
  assert.equal(B.status(B.find(c, "C1")).late, true);
});

test("debit: investigate 10 business days, liability tiers", () => {
  const c = {};
  B.add(c, { merchant: "ATM", amount: 400, account: "debit", reason: "unauthorized", statementOn: "2026-03-05", lostOn: "2026-03-06", noticeSentOn: "2026-03-09" });
  let s = B.status(B.find(c, "C1"));
  assert.equal(s.investigateBy, "2026-03-23");
  assert.match(s.liability, /\$50/);
  B.update(c, "C1", { noticeSentOn: "2026-03-12" });
  assert.match(B.status(B.find(c, "C1")).liability, /\$500/);
});

test("warnings and letters", () => {
  const c = {};
  B.add(c, { merchant: "Sofa <Barn>", amount: 900, statementOn: "2026-03-05", reason: "not-received", what: "Never delivered", last4: "9876", issuer: "Big Bank" });
  let w = B.warnings(c, { today: "2026-04-01" }).join(" | ");
  assert.match(w, /by 2026-05-04 \(33 days left\)/);
  assert.match(w, /try the merchant first/);
  assert.match(B.warnings(c, { today: "2026-06-01" }).join(" "), /60 days ended 2026-05-04/);
  B.addContact(c, "C1", { on: "2026-03-10", how: "email", result: "No answer" });
  B.update(c, "C1", { noticeSentOn: "2026-03-20" });
  w = B.warnings(c, { today: "2026-04-01" }).join(" | ");
  assert.match(w, /billing-error address/);
  assert.match(B.warnings(c, { today: "2026-07-01" }).join(" "), /time to resolve it \(2026-06-18\) has passed/);
  const x = B.find(c, "C1");
  const n = B.noticeHtml(x, { me: "Jane Roe", today: "2026-03-20" });
  assert.match(n, /Sofa &lt;Barn&gt;/);
  assert.match(n, /ending 9876/);
  assert.match(n, /Fair Credit Billing Act/);
  assert.match(n, /by email: No answer/);
  assert.match(B.merchantHtml(x, { today: "2026-03-10" }), /refund \$900\.00/);
  B.update(c, "C1", { resolvedOn: "2026-04-15" });
  assert.equal(B.warnings(c).length, 0);
});

test("deadlines", () => {
  const c = {};
  B.add(c, { merchant: "Gadget Co", amount: 100, statementOn: "2099-03-05" });
  B.add(c, { merchant: "Shop", amount: 50, statementOn: "2099-03-05", noticeSentOn: "2099-03-10" });
  const e = DeadlineRules.list(c, { now: new Date("2099-03-12T12:00:00Z") }).filter(x => /^billing-/.test(x.kind)).map(x => [x.kind, x.due]).sort();
  assert.deepEqual(e, [["billing-notice", "2099-05-04"], ["billing-resolve", "2099-06-08"]]);
});

test("case kind: chargeback", () => {
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "I want a chargeback for a sofa that was never delivered" } }).id, "chargeback");
  assert.equal(K.suggest({ billingDisputes: [{ id: "C1" }] }).id, "chargeback");
});
