const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/misclassification");
const DeadlineRules = require("../modules/deadline-rules");

test("validation", () => {
  const c = {};
  assert.ok(M.set(c, { startedOn: "March" }).error);
  assert.ok(M.set(c, { state: "Texas" }).error);
  assert.ok(M.answer(c, { nope: "yes" }).error);
  assert.ok(M.answer(c, { schedule: "maybe" }).error);
  assert.ok(M.addPay(c, { from: "2099-01-07", to: "2099-01-01", paid: "10" }).error);
  assert.ok(M.addPay(c, { from: "2099-01-01", to: "2099-01-07" }).error);
  assert.ok(M.removePay(c, "x").error);
});

test("lean counts each answer against the employee side", () => {
  const c = {};
  M.answer(c, { howControlled: "yes", schedule: "yes", tools: "yes", ownExpenses: "no", otherClients: "no", ownBusiness: "no" });
  let L = M.lean(c);
  assert.deepStrictEqual([L.employee, L.contractor, L.answered], [6, 0, 6]);
  assert.match(L.summary, /toward employee/);
  M.answer(c, { profitLoss: "yes", otherClients: "yes", ownBusiness: "yes", ownExpenses: "yes", tools: "no", schedule: "no" });
  L = M.lean(c);
  assert.deepStrictEqual([L.employee, L.contractor], [1, 6]);
  assert.match(L.summary, /contractor/);
  assert.match(M.lean({}).summary, /Answer more/);
});

test("pay per hour after expenses, overtime, minimum wage", () => {
  const c = {};
  M.addPay(c, { from: "2099-01-08", to: "2099-01-14", paid: "$900", hours: "40" });
  const r = M.addPay(c, { from: "2099-01-01", to: "2099-01-07", paid: "400", hours: "55", expenses: "100" });
  const P = M.payCheck(c);
  assert.strictEqual(P[0].from, "2099-01-01");
  assert.deepStrictEqual([P[0].hourly, P[0].belowMin, P[0].overtimeHours], [545, true, 15]);
  assert.deepStrictEqual([P[1].hourly, P[1].belowMin, P[1].overtimeHours], [2250, false, 0]);
  const w = M.warnings(c, { today: "2099-02-01" });
  assert.ok(w.some(x => x.includes("below the federal minimum")));
  assert.ok(w.some(x => x.includes("15 hours over 40")));
  assert.ok(w.some(x => x.includes("2101-01-07")));
  assert.ok(w.includes("Information, not legal advice."));
  assert.ok(M.removePay(c, r.pay.id).removed);
  assert.strictEqual(M.read(c).pay.length, 1);
});

test("ABC states, drafts and the deadline", () => {
  const c = {};
  M.set(c, { company: "FastDrop <LLC>", state: "ca", role: "Delivery driver", startedOn: "2098-03-01" });
  assert.ok(M.warnings(c).some(x => x.includes('"ABC" test')));
  M.answer(c, { schedule: "yes" });
  M.addPay(c, { from: "2099-01-01", to: "2099-01-07", paid: "400", hours: "30" });
  const a = M.agencyHtml(c, { name: "Pat" });
  assert.ok(a.includes("FastDrop &lt;LLC&gt;") && a.includes("Pat") && a.includes("Delivery driver"));
  const s = M.ss8Html(c);
  assert.ok(s.includes("Part II") && s.includes("[not answered]") && s.includes("<strong>Yes</strong>"));
  assert.ok(DeadlineRules.list(c, { now: "2099-02-01" }).some(x => x.id === "mcl-flsa" && x.due === "2101-01-07"));
  M.set(c, { claimFiledOn: "2099-02-01" });
  assert.deepStrictEqual(M.deadlineEntries(c, { today: "2099-02-02" }), []);
});
