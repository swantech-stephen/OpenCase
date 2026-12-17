const test = require("node:test");
const assert = require("node:assert");
const A = require("../modules/auto-repair");
const DeadlineRules = require("../modules/deadline-rules");

test("validation, charges and remove", () => {
  const c = {};
  assert.ok(A.set(c, { paidBy: "bitcoin" }).error);
  assert.ok(A.set(c, { paidOn: "Jan 1" }).error);
  assert.ok(A.toggleProblem(c, "nope").error);
  assert.ok(A.addLine(c, { desc: "" , amount: "5" }).error);
  assert.ok(A.addLine(c, { desc: "Brakes" }).error);
  assert.ok(A.addLine(c, { desc: "Brakes", amount: "5", approved: "maybe" }).error);
  const l = A.addLine(c, { desc: "Brakes", amount: "$1,200.50", approved: "verbal" }).line;
  assert.strictEqual(l.amount, 120050);
  A.toggleProblem(c, "held");
  assert.deepStrictEqual(A.read(c).problems, ["held"]);
  A.toggleProblem(c, "held");
  assert.deepStrictEqual(A.read(c).problems, []);
  assert.ok(A.remove(c, "nope").error);
  A.remove(c, l.id);
  assert.strictEqual(A.read(c).lines.length, 0);
});

test("totals, warnings, drafts and deadlines", () => {
  const c = {};
  A.set(c, { shop: "Quick Fix", car: "2012 Wagon", estimate: "400", estimateWritten: true, paidBy: "card", paidOn: "2099-01-10", paidUnderProtest: true, demandSentOn: "2099-01-12" });
  A.addLine(c, { desc: "Brake pads", amount: "380", approved: "written" });
  A.addLine(c, { desc: "Rotors", amount: "220" });
  A.toggleProblem(c, "overcharge", true); A.toggleProblem(c, "parts", true);
  assert.deepStrictEqual(A.totals(c), { charged: 60000, notApproved: 22000, verbal: 0, overEstimate: 20000 });
  const w = A.warnings(c, { today: "2099-01-11" }).join(" ");
  assert.match(w, /\$200\.00 over the \$400\.00 estimate/);
  assert.match(w, /\$220\.00 of the charges have no approval/);
  assert.match(w, /parts back/);
  assert.match(w, /not legal advice/);
  assert.match(A.disputeHtml(c, { name: "Pat" }), /refund \$220\.00 for work I did not approve/);
  assert.match(A.disputeHtml(c, {}), /paid under protest/);
  assert.match(A.partsHtml(c, {}), /itemized invoice/);
  assert.match(A.complaintHtml(c, {}), /Quick Fix/);
  assert.ok(!/<img/i.test(A.disputeHtml({ autoRepair: { shop: "<img src=x>" } }, {})));
  const ids = DeadlineRules.list(c, { now: "2099-01-11" }).map(x => x.id);
  assert.ok(ids.includes("arp-card")); assert.ok(ids.includes("arp-demand"));
  assert.strictEqual(A.dates(c).cardDisputeBy, "2099-03-11");
});
