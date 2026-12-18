// Roommate or co-tenant dispute (#1010)
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../modules/roommate-dispute");

const base = () => { const c = {}; R.set(c, { address: "12 Elm", myName: "Pat", landlord: "Acme" }); R.addPerson(c, { name: "Sam", share: "50" }); return c; };

test("people, costs and payments validate", () => {
  const c = base();
  assert.match(R.addPerson(c, {}).error, /name/);
  assert.match(R.addPerson(c, { name: "Lee", share: "60" }).error, /more than 100/);
  assert.match(R.addPerson(c, { name: "Lee", share: "2.5" }).error, /whole percent/);
  assert.match(R.addCost(c, { month: "Oct", amount: "5" }).error, /YYYY-MM/);
  assert.match(R.addCost(c, { amount: "0" }).error, /amount/);
  assert.match(R.addCost(c, { amount: "5", paidBy: "P9" }).error, /paidBy/);
  assert.match(R.addPayment(c, { from: "me", to: "me", amount: "5" }).error, /two different/);
  assert.match(R.set(c, { depositTo: "P7" }).error, /depositTo/);
  R.addCost(c, { amount: "50", paidBy: "P1" });
  assert.match(R.remove(c, "P1").error, /costs or payments/);
  assert.match(R.remove(c, "Z1").error, /No item/);
});

test("balances: shared rent, a bill, damage on one person, a payment and the deposit refund", () => {
  const c = base();
  R.addCost(c, { month: "2026-10", kind: "rent", amount: "2000" });
  R.addCost(c, { month: "2026-11", kind: "rent", amount: "2000" });
  R.addCost(c, { month: "2026-10", kind: "utility", amount: "100", paidBy: "P1" });
  R.addCost(c, { kind: "damage", amount: "300", chargeTo: "P1" });
  R.addPayment(c, { date: "2026-11-02", from: "P1", to: "me", amount: "500" });
  R.set(c, { deposit: "2000", depositBack: "1500", depositTo: "P1" });
  const A = R.analysis(c);
  assert.deepEqual(A.owing, [{ id: "P1", amount: 250000 }]);
  assert.equal(A.me.net, 250000);
  assert.equal(A.depositOneSided, true);
  assert.match(R.warnings(c).join(" "), /Sam owes \$2,500\.00/);
});

test("moved out on the lease, demand deadline and overdue", () => {
  const c = base();
  R.addCost(c, { month: "2026-10", amount: "2000" });
  R.updatePerson(c, "P1", { outOn: "2026-10-15" });
  assert.match(R.warnings(c).join(" "), /still on the lease/);
  R.set(c, { demandOn: "2026-11-01", replyDays: "10" });
  assert.deepEqual(R.deadlineEntries(c).map(e => [e.id, e.due]), [["rmd-demand", "2026-11-11"]]);
  assert.equal(R.analysis(c, { today: "2026-11-20" }).overdue, true);
  assert.match(R.warnings(c, { today: "2026-11-20" }).join(" "), /Small claims/);
});

test("drafts and the disclaimer", () => {
  const c = base();
  R.addCost(c, { month: "2026-10", kind: "rent", amount: "2000" });
  assert.match(R.demandHtml(c, { to: "P1" }), /\$1,000\.00/);
  assert.match(R.agreementHtml(c), /Sam: 50 percent/);
  assert.match(R.landlordHtml(c, { person: "P1" }), /Sam/);
  assert.match(R.warnings(c).at(-1), /^Information, not legal advice\.$/);
});
