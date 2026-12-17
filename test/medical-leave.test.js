const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/medical-leave");
const DeadlineRules = require("../modules/deadline-rules");

test("validation", () => {
  const c = {};
  assert.ok(M.set(c, { hiredOn: "June" }).error);
  assert.ok(M.set(c, { state: "Ohio" }).error);
  assert.ok(M.set(c, { reason: "vacation" }).error);
  assert.ok(M.addLeave(c, { from: "2099-01-10", to: "2099-01-01" }).error);
  assert.ok(M.addLeave(c, { from: "x", to: "2099-01-01" }).error);
  assert.ok(M.removeLeave(c, "x").error);
});

test("eligibility: each check yes, no or unknown", () => {
  const c = {};
  assert.strictEqual(M.eligibility(c).eligible, null);
  M.set(c, { employees: "120", nearby: true, hiredOn: "2098-01-01", hours: "1300", requestedOn: "2099-01-02" });
  assert.strictEqual(M.eligibility(c).eligible, true);
  M.set(c, { requestedOn: "2098-12-01" });
  assert.strictEqual(M.eligibility(c).checks.find(x => x.key === "months").ok, false);
  M.set(c, { requestedOn: "2099-01-02", employees: "30" });
  const E = M.eligibility(c);
  assert.strictEqual(E.eligible, false);
  assert.strictEqual(E.checks.find(x => x.key === "nearby").ok, false);
  assert.ok(M.warnings(c).some(w => w.includes("may not cover you") && w.includes("state")));
});

test("leave log counts weekdays and the yearly limit", () => {
  const c = {};
  const r = M.addLeave(c, { from: "2099-03-09", to: "2099-03-20" });
  assert.strictEqual(r.leave.days, 10);
  M.addLeave(c, { from: "2099-04-01", to: "2099-04-30", days: "3", note: "appointments" });
  assert.deepStrictEqual(M.used(c), { days: 13, weeks: 2.6, limitWeeks: 12, leftWeeks: 9.4 });
  M.set(c, { reason: "military" });
  assert.strictEqual(M.used(c).limitWeeks, 26);
  assert.ok(M.removeLeave(c, r.leave.id).removed);
});

test("notice, certification, firing timing and deadlines", () => {
  const c = {};
  M.set(c, { employer: "Acme <Co>", requestedOn: "2099-03-02", certAskedOn: "2099-03-03" });
  assert.deepStrictEqual([M.dates(c).noticeBy, M.dates(c).certDueBy], ["2099-03-09", "2099-03-18"]);
  let w = M.warnings(c, { today: "2099-03-10" });
  assert.ok(w.some(x => x.includes("No eligibility notice")));
  assert.ok(w.some(x => x.includes("due back by 2099-03-18")));
  assert.ok(M.warnings(c, { today: "2099-03-20" }).some(x => x.includes("was due back 2099-03-18")));
  assert.ok(DeadlineRules.list(c, { now: "2099-03-10" }).some(x => x.id === "fml-cert"));
  M.set(c, { noticeOn: "2099-03-12", certSentOn: "2099-03-15", firedOn: "2099-04-01" });
  w = M.warnings(c, { today: "2099-04-02" });
  assert.ok(w.some(x => x.includes("after the 5 business days")));
  assert.ok(w.some(x => x.includes("soon after asking")));
  assert.ok(w.some(x => x.includes("2101-04-01")));
  const ids = M.deadlineEntries(c, { today: "2099-04-02" }).map(x => x.id);
  assert.deepStrictEqual(ids, ["fml-suit"]);
  M.set(c, { reason: "pregnancy" });
  assert.ok(M.deadlineEntries(c, { today: "2099-04-02" }).some(x => x.id === "fml-eeoc" && x.due === "2099-09-28"));
  assert.ok(M.warnings(c).some(x => x.includes("Pregnant Workers Fairness Act")));
  assert.ok(M.requestHtml(c, { name: "Pat" }).includes("Acme &lt;Co&gt;") && M.requestHtml(c).includes("Pregnant Workers Fairness Act"));
  assert.ok(M.certHtml(c).includes("7 days") && M.whdHtml(c).includes("Let go"));
});
