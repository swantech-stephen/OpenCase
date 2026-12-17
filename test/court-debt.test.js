const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/court-debt");
const DeadlineRules = require("../modules/deadline-rules");

test("validation", () => {
  const c = {};
  assert.match(D.addCase(c, {}).error, /court or the case/);
  assert.match(D.addCase(c, { court: "X", kind: "parking" }).error, /Kind/);
  assert.match(D.addCase(c, { court: "X", consequence: "jail" }).error, /Consequence/);
  assert.match(D.addCase(c, { court: "X", dueOn: "soon" }).error, /dueOn/);
  assert.match(D.addCase(c, { court: "X", owed: "lots" }).error, /Amount owed/);
  const id = D.addCase(c, { court: "X" }).case.id;
  assert.match(D.updateCase(c, "C9", {}).error, /No case/);
  assert.match(D.updateCase(c, id, { result: "maybe" }).error, /Result/);
  assert.match(D.addPayment(c, { caseId: "C9" }).error, /which case/);
  assert.match(D.addPayment(c, { caseId: id, on: "x" }).error, /Payment date/);
  assert.match(D.addPayment(c, { caseId: id, on: "2026-01-01", amount: "0" }).error, /above 0/);
});

test("balances, finances from Fee waiver, removing a case drops its payments", () => {
  const c = {};
  const a = D.addCase(c, { court: "Fulton Traffic", caseNumber: "T-1", owed: "850", dueOn: "2026-01-10" }).case;
  const b = D.addCase(c, { court: "City Court", caseNumber: "M-2", owed: 30000 }).case;
  D.addPayment(c, { caseId: a.id, on: "2026-01-05", amount: "50" });
  D.addPayment(c, { caseId: b.id, on: "2026-01-06", amount: "400" });
  assert.deepEqual([D.balances(c).owed, D.balances(c).paid, D.balances(c).left], [115000, 45000, 80000]);
  assert.equal(D.balances(c).rows[1].left, 0, "never below 0");
  assert.equal(D.finances(c), null);
  c.feeWaiver = { household: 2, income: { wages: 1200 }, expenses: { housing: 900, food: 400 }, benefits: ["snap"] };
  assert.deepEqual(D.finances(c), { household: 2, income: 120000, expenses: 130000, left: -10000, percentOfGuideline: 68, guidelineYear: 2025, benefits: ["SNAP (food stamps)"] });
  assert.ok(D.remove(c, "cases", b.id));
  assert.equal(D.read(c).payments.length, 1);
});

test("warnings", () => {
  const c = {};
  assert.match(D.warnings(c).join(), /Add each ticket/);
  const a = D.addCase(c, { court: "Fulton Traffic", caseNumber: "T-1", owed: "850", dueOn: "2026-01-10", consequence: "license", hearingOn: "2026-03-01" }).case;
  D.addCase(c, { court: "City Court", owed: "200", consequence: "warrant" });
  let w = D.warnings(c, { today: "2026-02-01" }).join(" | ");
  assert.match(w, /T-1: \$850\.00 was due January 10, 2026/);
  assert.match(w, /license is suspended/);
  assert.match(w, /City Court: there's a warrant/);
  assert.match(w, /hearing March 1, 2026/);
  assert.match(w, /Enter income, expenses and benefits in Fee waiver/);
  assert.match(w, /Bearden v\. Georgia/);
  c.feeWaiver = { household: 1, income: { benefits: 900 }, expenses: { housing: 700 }, benefits: ["ssi"] };
  D.updateCase(c, a.id, { askedOn: "2026-01-20", result: "denied" });
  w = D.warnings(c, { today: "2026-02-01" }).join(" | ");
  assert.doesNotMatch(w, /T-1: \$850\.00 was due/);
  assert.match(w, /request was denied/);
  assert.match(w, /You receive SSI/);
  assert.match(w, /\$200\.00 is left each month/);
});

test("drafts, deadlines and case kind", () => {
  const c = { feeWaiver: { household: 3, income: { wages: 1500 }, expenses: { housing: 1100, food: 600 }, benefits: ["medicaid"] } };
  const a = D.addCase(c, { court: "Fulton <Traffic>", caseNumber: "T-1", owed: "850", dueOn: "2099-01-10", hearingOn: "2099-02-01", consequence: "license" }).case;
  D.addPayment(c, { caseId: a.id, on: "2099-01-02", amount: "50" });
  assert.match(D.requestHtml(c, { name: "Pat", ask: "service" }), /Fulton &lt;Traffic&gt;[\s\S]*community service[\s\S]*\$800\.00[\s\S]*paid \$50\.00[\s\S]*Household of 3[\s\S]*Medicaid[\s\S]*license/);
  assert.match(D.requestHtml(c), /payment plan of \$\[amount\]/);
  assert.match(D.statementHtml(c), /T-1: \$850\.00, paid \$50\.00, left \$800\.00 \(license suspended or will be\)[\s\S]*Bearden/);
  assert.match(D.reinstatementHtml(c, { name: "Pat" }), /suspended for not paying \$800\.00[\s\S]*set up a payment plan/);
  const e = DeadlineRules.list(c, { now: new Date("2099-01-05T12:00:00Z") }).filter(x => x.kind === "court-debt");
  assert.deepEqual(e.map(x => x.id).sort(), ["cd-due-C1", "cd-hearing-C1"]);
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "I can't pay my traffic ticket and court fines" } }).id, "courtdebt");
});
