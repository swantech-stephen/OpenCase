// Buy now, pay later dispute (#1012)
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../modules/bnpl-dispute");

const plan = (c, f = {}) => B.addPlan(c, { lender: "Klarna", merchant: "Shoe Co", order: "77", amount: "100.00", firstOn: "2026-01-01", ...f }).item;

test("addPlan and updatePlan validate", () => {
  const c = {};
  assert.match(B.addPlan(c, {}).error, /lender or the merchant/);
  assert.match(B.addPlan(c, { lender: "Affirm" }).error, /amount/);
  assert.match(B.addPlan(c, { lender: "Affirm", amount: "10", problem: "meh" }).error, /problem is one of/);
  const x = plan(c);
  assert.deepEqual([x.id, x.amount, x.count, x.every, x.status], ["L1", 10000, 4, 14, "open"]);
  assert.match(B.updatePlan(c, "L9", {}).error, /No plan/);
  assert.equal(B.removePlan(c, "L1").ok, true);
  assert.match(B.removePlan(c, "L1").error, /No plan/);
});

test("installments split the amount and the last takes the rounding", () => {
  const c = {}, x = plan(c, { amount: "100.01" });
  assert.deepEqual(B.installments(x).map(i => [i.on, i.amount]), [["2026-01-01", 2500], ["2026-01-15", 2500], ["2026-01-29", 2500], ["2026-02-12", 2501]]);
});

test("analysis flags installments after the problem, fees in dispute and an overdue answer", () => {
  const c = {};
  plan(c, { problem: "returned", problemOn: "2026-01-10", lenderOn: "2026-01-12", paid: "50", lateFees: "7" });
  plan(c, { lender: "Affirm", problem: "", firstOn: "2026-12-01" });
  const A = B.analysis(c, { today: "2026-03-01" });
  assert.deepEqual(A.rows[0].afterProblem, [2, 3, 4]);
  assert.equal(A.rows[0].disputed, 5700);
  assert.deepEqual([A.feesInDispute, A.overdue, A.noLender, A.disputed], [["L1"], ["L1"], [], 5700]);
  assert.equal(A.rows[1].next, null, "no problem, nothing to watch");
  B.updatePlan(c, "L1", { status: "resolved" });
  assert.equal(B.analysis(c, { today: "2026-03-01" }).disputed, 0);
});

test("warnings, drafts and deadlines", () => {
  const c = {};
  B.set(c, { payWith: "credit" });
  plan(c, { problem: "notArrived", problemOn: "2099-01-02", firstOn: "2099-01-01" });
  const w = B.warnings(c, { today: "2099-01-20" });
  assert.match(w.join(" "), /L1: open a dispute with the lender/);
  assert.match(w.join(" "), /credit card can also be disputed/);
  assert.equal(w.at(-1), "Information, not legal advice.");
  assert.match(B.lenderHtml(c, { name: "Pat" }), /Klarna/);
  assert.match(B.merchantHtml(c, {}), /Shoe Co/);
  assert.match(B.cfpbHtml(c, {}), /Consumer Financial Protection Bureau/);
  assert.match(B.cardHtml(c, {}), /Credit card issuer/);
  B.updatePlan(c, "L1", { lenderOn: "2099-01-05" });
  const d = B.deadlineEntries(c).map(e => e.id);
  assert.ok(d.includes("bnp-L1-reply"));
});
