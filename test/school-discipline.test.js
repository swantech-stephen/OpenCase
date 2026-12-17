const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/school-discipline");
const DeadlineRules = require("../modules/deadline-rules");

test("school discipline: set checks values and keeps a clean record", () => {
  const c = {};
  assert.match(S.set(c, { action: "detention" }).error, /action is one of/);
  assert.match(S.set(c, { hearingOn: "next week" }).error, /YYYY-MM-DD/);
  S.set(c, { action: "expulsion", student: "J.D.", daysOut: "12", appealDays: "abc" });
  const r = S.read(c);
  assert.strictEqual(r.action, "expulsion"); assert.strictEqual(r.daysOut, 12); assert.strictEqual(r.appealDays, 10);
  assert.strictEqual(S.read({}).action, "");
});

test("school days skip weekends", () => {
  assert.strictEqual(S.addSchoolDays("2099-01-02", 10), "2099-01-16"); // Fri + 10 weekdays
});

test("dates: manifestation review only with a plan; appeal from the decision", () => {
  const c = {}; S.set(c, { action: "longSuspension", removalOn: "2099-01-02", decisionOn: "2099-01-20", appealDays: "14" });
  assert.deepStrictEqual(S.dates(c), { mdrBy: "", appealBy: "2099-02-03", servicesFrom: "" });
  S.set(c, { plan: "iep" });
  assert.strictEqual(S.dates(c).mdrBy, "2099-01-16");
  S.set(c, { result: "reversed" });
  assert.strictEqual(S.dates(c).appealBy, "");
});

test("warnings: short vs long, IEP review, suspected disability", () => {
  const c = {}; S.set(c, { action: "shortSuspension", daysOut: "3" });
  assert.ok(S.warnings(c).some(w => /Goss v\. Lopez/.test(w)));
  S.set(c, { action: "expulsion", plan: "suspected", removalOn: "2099-01-02" });
  const w = S.warnings(c, { today: "2099-01-05" }).join("\n");
  assert.match(w, /hearing before someone who decides fairly/);
  assert.match(w, /manifestation determination review by about 2099-01-16/);
  assert.match(w, /300\.534/);
  assert.match(w, /Information, not legal advice/);
  assert.match(S.warnings(c, { today: "2099-02-01" }).join("\n"), /should have been held/);
  S.set(c, { mdrOn: "2099-01-10", mdrResult: "no" });
  assert.match(S.warnings(c, { today: "2099-01-11" }).join("\n"), /expedited due process hearing/);
});

test("drafts carry the facts and escape them", () => {
  const c = {}; S.set(c, { action: "expulsion", student: "<b>Sam</b>", charge: "fighting", codeSection: "4.2", hearingOn: "2099-03-01", plan: "504", decisionOn: "2099-03-05", mdrResult: "no" });
  const ev = S.evidenceRequestHtml(c, { name: "Pat", today: "2099-02-01" });
  assert.match(ev, /&lt;b&gt;Sam/); assert.match(ev, /fighting/); assert.match(ev, /4\.2/); assert.match(ev, /300\.530\(e\)/); assert.doesNotMatch(ev, /<b>Sam/);
  assert.match(S.postponeHtml(c, { today: "2099-02-01" }), /March 1, 2099/);
  assert.match(S.statementHtml(c, { today: "2099-02-01" }), /Written statement of &lt;b&gt;Sam/);
  const ap = S.appealHtml(c, { today: "2099-03-06" });
  assert.match(ap, /expulsion/); assert.match(ap, /disagree with the finding/);
});

test("deadlines: hearing, review and appeal, only future ones", () => {
  const c = {}; S.set(c, { action: "expulsion", plan: "iep", removalOn: "2099-01-02", hearingOn: "2099-01-12" });
  const ids = DeadlineRules.list(c, { now: "2099-01-05" }).map(d => d.id);
  assert.ok(ids.includes("sdx-hearing") && ids.includes("sdx-mdr"));
  S.set(c, { decisionOn: "2099-01-13", mdrOn: "2099-01-12" });
  const after = S.deadlineEntries(c, { today: "2099-01-14" }).map(d => d.id);
  assert.deepStrictEqual(after, ["sdx-appeal"]);
  assert.deepStrictEqual(S.deadlineEntries(c, { today: "2099-03-01" }), []);
});
