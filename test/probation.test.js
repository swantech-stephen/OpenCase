const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/probation");
const DeadlineRules = require("../modules/deadline-rules");

test("probation: term, conditions, progress and warnings", () => {
  const c = {};
  assert.ok(P.set(c, { sentencedOn: "soon" }).error);
  assert.ok(P.set(c, { termMonths: "1.5" }).error);
  assert.ok(P.addCondition(c, { kind: "chores" }).error);
  assert.ok(P.addCheckIn(c, {}).error);
  P.set(c, { caseNumber: "CR-27-100", sentencedOn: "2027-01-31", termMonths: 24, earlyMonths: 12, earlyRule: "after half the term", officer: "Officer Diaz", state: "fl" });
  const svc = P.addCondition(c, { kind: "service", what: "Community service", needed: 100, dueOn: "2027-12-31" }).condition;
  const fee = P.addCondition(c, { kind: "money", what: "Restitution", needed: "1,200" }).condition;
  const cls = P.addCondition(c, { kind: "classes", what: "Anger management", needed: 12 }).condition;
  P.addCondition(c, { kind: "travel", what: "Stay in the county" });
  assert.ok(P.progress(c, "K4", { add: 1 }).error);
  P.progress(c, svc.id, { add: 10 }); P.progress(c, fee.id, { add: "300" }); P.progress(c, cls.id, { add: 12 });
  P.addCheckIn(c, { on: "2027-06-01", done: true }); P.addCheckIn(c, { on: "2027-07-01" }); P.addCheckIn(c, { on: "2027-07-20" });
  const A = P.analysis(c, { today: "2027-07-15" });
  assert.strictEqual(A.endsOn, "2029-01-31"); assert.strictEqual(A.earlyOn, "2028-01-31"); assert.strictEqual(P.addMonths("2027-01-31", 1), "2027-02-28");
  assert.strictEqual(A.owed, 90000); assert.strictEqual(A.missed, 1);
  const byId = Object.fromEntries(A.conditions.map(x => [x.id, x]));
  assert.strictEqual(byId[svc.id].label, "10 hours of 100 hours"); assert.ok(byId[svc.id].behind);
  assert.ok(byId[cls.id].met); assert.strictEqual(byId[fee.id].label, "$300.00 of $1,200.00");
  const w = P.warnings(c, { today: "2027-07-15" }).join(" ");
  assert.match(w, /Next check-in: 2027-07-20/); assert.match(w, /1 past check-in isn't marked done/);
  assert.match(w, /Community service is behind schedule: 10 hours of 100 hours\. Due 2027-12-31\./);
  assert.match(w, /Balance owed .*\$900\.00/); assert.match(w, /early termination may be possible from 2028-01-31/);
  assert.match(w, /permission from your officer/); assert.match(w, /Information, not legal advice\.$/);
  P.addViolation(c, { noticeOn: "2027-07-10", what: "Missed check-in", hearingOn: "2027-08-05" });
  assert.match(P.warnings(c, { today: "2027-07-15" })[0], /public defender/);
});

test("probation: drafts and deadlines", () => {
  const c = {};
  P.set(c, { caseNumber: "CR-27-100", court: "County Court", sentencedOn: "2027-01-31", termMonths: 24, earlyMonths: 12, officer: "Officer Diaz" });
  const s = P.addCondition(c, { kind: "service", what: "Community service", needed: 40, dueOn: "2027-09-30" }).condition;
  P.progress(c, s.id, { add: 40 });
  P.addCondition(c, { kind: "money", what: "Court costs", needed: 250, dueOn: "2027-10-31" });
  P.addCheckIn(c, { on: "2027-08-01", done: true }); P.addCheckIn(c, { on: "2027-09-01" });
  const v = P.addViolation(c, { what: "Late payment", noticeOn: "2027-08-10", hearingOn: "2027-09-12" }).violation;
  assert.match(P.summaryHtml(c, { name: "Sam", today: "2027-08-15" }), /Community service: 40 hours of 40 hours \(complete\)/);
  assert.match(P.officerLetterHtml(c, { name: "Sam", today: "2027-08-15" }), /I still owe \$250\.00/);
  assert.match(P.earlyTerminationHtml(c, { today: "2027-08-15" }), /eligible from January 31, 2028/);
  const ids = DeadlineRules.list(c, { now: "2027-08-15" }).filter(e => e.kind === "probation").map(e => [e.id, e.due]).sort();
  assert.deepStrictEqual(ids, [["prob-check-V2", "2027-09-01"], ["prob-cond-K2", "2027-10-31"], ["prob-early", "2028-01-31"], ["prob-ends", "2029-01-31"], ["prob-hearing-X1", "2027-09-12"]]);
  P.updateViolation(c, v.id, { result: "Dismissed" });
  assert.ok(!P.deadlineEntries(c, { today: "2027-08-15" }).some(e => e.id.startsWith("prob-hearing")));
});

test("probation: a case kind", () => {
  const k = require("../modules/case-kinds").KINDS.find(x => x.id === "probation");
  assert.ok(k && k.open === "openProbation" && k.data === "probation");
});
