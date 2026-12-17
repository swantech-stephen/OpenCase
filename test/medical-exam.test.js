const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/medical-exam");
const DeadlineRules = require("../modules/deadline-rules");

test("add and edit; ids count up; unknown values fall back", () => {
  const c = {};
  assert.match(M.add(c, {}).error, /Name the person/);
  const e = M.add(c, { examinee: "Pat Doe", kind: "x", status: "y", hours: "2.3" }).exam;
  assert.deepStrictEqual([e.id, e.kind, e.status, e.hours], ["ME1", "physical", "requested", 2.5]);
  assert.strictEqual(M.add(c, { examinee: "Pat Doe", kind: "mental" }).exam.id, "ME2");
  M.edit(c, "me1", { status: "agreed", recording: "on" });
  assert.strictEqual(M.find(c, "ME1").status, "agreed");
  assert.strictEqual(M.find(c, "ME1").recording, true);
});

test("what's missing: condition, examiner, place, length, scope, tests for a mental exam, the report", () => {
  const c = {};
  const e = M.add(c, { examinee: "Pat", kind: "mental" }).exam;
  const m = M.missing(e).join(" ");
  for (const w of ["condition in controversy", "examiner", "date, time and place", "how long", "scope", "tests allowed", "attend"]) assert.match(m, new RegExp(w));
  M.edit(c, e.id, { condition: "anxiety", examiner: "Dr. Roe", date: "2026-07-01", place: "Office", hours: 3, scope: "Interview", tests: "MMPI-2", observer: "None", status: "done" });
  assert.deepStrictEqual(M.missing(e).length, 1);
  assert.match(M.missing(e)[0], /waives privilege/);
});

test("drafts carry the conditions; Georgia cites its rule", () => {
  const c = {};
  const e = M.add(c, { examinee: "Pat Doe", examiner: "Dr. Roe", specialty: "orthopedics", condition: "the left knee injury", date: "2026-07-01", time: "9:00 AM", place: "100 Main St", hours: 2, observer: "A support person" }).exam;
  const s = M.stipulationHtml(e);
  assert.match(s, /Dr\. Roe, orthopedics/);
  assert.match(s, /no more than 2 hours/);
  assert.match(s, /limited to the left knee injury/);
  assert.match(s, /No invasive/);
  assert.match(M.protectiveMotionHtml(e, { law: "GA", reasons: "They want a full-body exam." }), /9-11-26\(c\).*9-11-35\(a\)/s);
  assert.match(M.reportRequestHtml(e), /35\(b\)/);
});

test("the exam day and the report reminder are on the deadline list", () => {
  const c = {};
  M.add(c, { examinee: "Pat", date: "2026-07-01", status: "agreed" });
  const ids = DeadlineRules.list(c, { now: new Date("2026-06-02T12:00:00Z") }).map(d => d.id);
  assert.ok(ids.includes("med-exam-ME1"));
  assert.ok(ids.includes("med-exam-report-ME1"));
  M.edit(c, "ME1", { reportRequestedOn: "2026-07-02" });
  assert.ok(!M.deadlineEntries(c, { today: "2026-06-02" }).some(d => d.id === "med-exam-report-ME1"));
});
