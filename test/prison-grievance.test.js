const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/prison-grievance");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and the federal levels", () => {
  const c = {};
  assert.ok(P.set(c, { system: "moon" }).error);
  P.set(c, { system: "bop", facility: "FCI Example" });
  assert.deepStrictEqual(P.read(c).levels.map(l => l.fileDays), [20, 20, 30]);
  assert.ok(P.addGrievance(c, {}).error);
  assert.ok(P.addGrievance(c, { issue: "x", incidentOn: "5/3/2099" }).error);
  const g = P.addGrievance(c, { issue: "Denied insulin", incidentOn: "2099-05-03" }).grievance;
  assert.ok(P.setStep(c, g.id, 9, { filedOn: "2099-05-10" }).error);
  assert.ok(P.setStep(c, g.id, 0, { result: "maybe" }).error);
  assert.ok(P.add(c, "sickCalls", {}).error);
  assert.ok(P.add(c, "pets", { name: "x" }).error);
  assert.ok(P.remove(c, "grievances", "nope").error);
});

test("status walks the levels to exhausted", () => {
  const c = {}, today = "2099-05-04";
  P.set(c, { system: "bop" });
  const g = P.addGrievance(c, { issue: "Denied insulin", incidentOn: "2099-05-03" }).grievance;
  const st = () => P.status(c, P.read(c).grievances[0], { today });
  assert.strictEqual(st().stage, "not-filed");
  assert.strictEqual(st().due, "2099-05-23");
  P.setStep(c, g.id, 0, { filedOn: "2099-05-10", answeredOn: "2099-05-20", result: "denied" });
  assert.strictEqual(st().stage, "appeal");
  assert.strictEqual(st().due, "2099-06-09");
  P.setStep(c, g.id, 1, { filedOn: "2099-06-01", answeredOn: "2099-06-20", result: "denied" });
  P.setStep(c, g.id, 2, { filedOn: "2099-07-01", answeredOn: "2099-07-30", result: "denied" });
  assert.strictEqual(st().stage, "exhausted");
  const g2 = P.addGrievance(c, { issue: "Cell flooded", incidentOn: "2099-05-01" }).grievance;
  P.setStep(c, g2.id, 0, { filedOn: "2099-05-05", result: "rejected" });
  assert.strictEqual(P.status(c, P.read(c).grievances[1], { today }).stage, "rejected");
});

test("drafts, warnings and deadlines", () => {
  const c = {};
  P.set(c, { system: "state", facility: "Example State Prison", idNumber: "A123" });
  const g = P.addGrievance(c, { issue: "Officer used force", incidentOn: "2099-05-03", people: "Officer Doe" }).grievance;
  P.add(c, "witnesses", { name: "Lee", number: "B456", saw: "the whole thing" });
  assert.match(P.grievanceHtml(c, g.id, { name: "Pat" }), /Officer used force/);
  assert.match(P.timelineHtml(c, { name: "Pat" }), /Example State Prison/);
  assert.match(P.recordsHtml(c, { name: "Pat" }), /A123/);
  assert.ok(P.warnings(c).some(w => /1997e/.test(w)));
  const ids = DeadlineRules.list(c, { now: "2099-05-04" }).map(d => d.id);
  assert.ok(ids.some(id => id.startsWith(`pgv-${g.id}-0`)));
});
