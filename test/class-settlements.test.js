const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/class-settlements");
const DeadlineRules = require("../modules/deadline-rules");

const notice = { name: "In re Acme Data Breach", court: "N.D. Cal.", caseNumber: "3:24-cv-1", claimBy: "2099-05-01", optOutBy: "2099-03-01", objectBy: "2099-03-01", hearingOn: "2099-06-01" };

test("validation, edit and remove", () => {
  const c = {};
  assert.ok(C.add(c, {}).error);
  assert.ok(C.add(c, { name: "X", choice: "sue" }).error);
  assert.ok(C.add(c, { name: "X", claimBy: "May 1" }).error);
  const s = C.add(c, notice).settlement;
  assert.ok(C.edit(c, "nope", {}).error);
  assert.ok(C.edit(c, s.id, { name: "" }).error);
  assert.strictEqual(C.edit(c, s.id, { claimId: "AB12" }).settlement.claimId, "AB12");
  assert.ok(C.remove(c, "nope").error);
  C.remove(c, s.id);
  assert.strictEqual(C.list(c).length, 0);
});

test("the choice decides which deadlines count", () => {
  const c = {};
  const s = C.add(c, notice).settlement;
  const keys = () => C.deadlineEntries(c, { today: "2099-02-01" }).map(e => e.id.split("-").pop());
  assert.deepStrictEqual(keys(), ["optout", "object", "claim", "hearing"]);
  assert.strictEqual(C.status(C.list(c)[0], { today: "2099-02-01" }).text, "Opt out by 2099-03-01.");
  C.edit(c, s.id, { choice: "optout" });
  assert.deepStrictEqual(keys(), ["optout"]);
  C.edit(c, s.id, { choice: "object" });
  assert.deepStrictEqual(keys(), ["object", "claim", "hearing"]);
  C.edit(c, s.id, { choice: "claim", doneOn: "2099-01-20" });
  assert.deepStrictEqual(keys(), ["hearing"]);
  assert.ok(DeadlineRules.list(c, { now: "2099-02-01" }).some(d => d.id === `cls-${s.id}-hearing`));
});

test("warnings and drafts", () => {
  const x = C.add({}, { ...notice, choice: "object", covers: "My data was in the breach", claimId: "AB12" }).settlement;
  const w = C.warnings(x, { today: "2099-04-01" }).join(" ");
  assert.match(w, /docket/);
  assert.match(w, /Passed: .*object/);
  assert.match(w, /Information, not legal advice/);
  assert.match(C.optOutHtml(x, { name: "Pat" }), /REQUEST FOR EXCLUSION/);
  assert.match(C.optOutHtml(x), /3:24-cv-1/);
  const o = C.objectionHtml(x, { reasons: "Fees are too high", speak: true });
  assert.match(o, /Fees are too high/);
  assert.match(o, /intend to appear/);
  assert.match(o, /My data was in the breach/);
});
