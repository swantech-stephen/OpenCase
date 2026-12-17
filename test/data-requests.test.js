const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/data-requests");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and editing", () => {
  const c = {};
  assert.ok(D.add(c, {}).error);
  assert.ok(D.add(c, { company: "Acme", law: "mars" }).error);
  assert.ok(D.add(c, { company: "Acme", sentOn: "1/2/2099" }).error);
  const r = D.add(c, { company: "Acme", law: "ccpa", kind: "access" }).request;
  assert.ok(D.edit(c, r.id, { result: "maybe" }).error);
  assert.ok(D.edit(c, "nope", {}).error);
  assert.ok(D.edit(c, r.id, { company: "" }).error);
  D.edit(c, r.id, { sentOn: "2099-01-01" });
  assert.strictEqual(D.list(c)[0].sentOn, "2099-01-01");
  D.remove(c, r.id);
  assert.strictEqual(D.list(c).length, 0);
});

test("clocks: 45 days, extension, GDPR months, overdue, appeal", () => {
  const c = {};
  const r = D.add(c, { company: "Acme", law: "va", kind: "access", sentOn: "2099-01-01" }).request;
  const st = (today) => D.status(D.list(c)[0], { today });
  assert.deepStrictEqual([st("2099-01-02").stage, st("2099-01-02").due], ["waiting", "2099-02-15"]);
  assert.strictEqual(st("2099-02-16").stage, "overdue");
  D.edit(c, r.id, { extendedOn: "2099-02-01" });
  assert.strictEqual(st("2099-02-16").due, "2099-04-01");
  D.edit(c, r.id, { answeredOn: "2099-03-01", result: "denied" });
  assert.strictEqual(st("2099-03-02").stage, "answered");
  assert.match(st("2099-03-02").text, /appeal/);
  D.edit(c, r.id, { appealedOn: "2099-03-05" });
  assert.deepStrictEqual([st("2099-03-06").stage, st("2099-03-06").due], ["appeal", "2099-05-04"]);
  const g = D.add(c, { company: "EuCo", law: "gdpr", sentOn: "2099-01-31" }).request;
  assert.strictEqual(D.due(D.list(c).find(x => x.id === g.id)), "2099-03-03");
});

test("warnings, drafts and deadlines", () => {
  const c = {};
  const r = D.add(c, { company: "Acme", law: "ccpa", kind: "delete", sentOn: "2099-01-01" }).request;
  assert.match(D.warnings(c).join(" "), /spoliation/);
  assert.match(D.requestHtml(c, r.id, { name: "Pat" }), /Request to delete/);
  assert.match(D.followupHtml(c, r.id, { name: "Pat" }), /10 days/);
  assert.match(D.complaintHtml(c, r.id, { name: "Pat", today: "2099-03-01" }), /did not answer/);
  assert.ok(DeadlineRules.list(c, { now: "2099-01-02" }).some(d => d.id === `dsr-${r.id}-waiting`));
});
