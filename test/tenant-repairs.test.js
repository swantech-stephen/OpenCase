const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/tenant-repairs");
const DeadlineRules = require("../modules/deadline-rules");

test("validation, problems and requests", () => {
  const c = {};
  assert.match(T.set(c, { state: "ZZ" }).error, /State/);
  assert.match(T.addProblem(c, {}).error, /wrong/);
  assert.match(T.addProblem(c, { what: "x", severity: "meh" }).error, /Severity/);
  assert.match(T.addRequest(c, { on: "2026-01-01", how: "pigeon" }).error, /How/);
  T.addProblem(c, { room: "Kitchen", what: "Leak under the sink", startedOn: "2026-02-01" });
  T.addProblem(c, { what: "No heat", severity: "urgent" });
  const r = T.addRequest(c, { on: "2026-02-05", how: "phone" }).request;
  assert.deepEqual(r.problemIds, ["P1", "P2"]);
  T.updateProblem(c, "P2", { fixedOn: "2026-02-06" });
  T.set(c, { state: "FL" });
  T.addRequest(c, { on: "2026-02-10", how: "letter", problemIds: ["P1"] });
  assert.deepEqual(T.status(c), [{ id: "P1", what: "Leak under the sink", severity: "serious", asked: 2, firstWritten: "2026-02-10", fixBy: "2026-02-17", days: 7 }]);
});

test("warnings", () => {
  const c = {};
  T.set(c, { state: "TX", rentCurrent: false, noticeToVacateOn: "2026-03-01" });
  T.addProblem(c, { what: "No hot water", severity: "urgent" });
  T.addRequest(c, { on: "2026-02-10", how: "text" });
  T.addProblem(c, { what: "Mold" });
  const w = T.warnings(c, { today: "2026-02-20" }).join(" | ");
  assert.match(w, /"Mold": no written request/);
  assert.match(w, /"No hot water": asked in writing on 2026-02-10; 7 days/);
  assert.match(w, /code enforcement/);
  assert.match(w, /Link dated photos/);
  assert.match(w, /not current/);
  assert.match(w, /Retaliation may be a defense \(Tex\. Prop\. Code § 92\.331\)/);
  assert.match(w, /§ 92\.0561/);
  assert.match(w, /Don't hold back rent/);
});

test("letters", () => {
  const c = {};
  T.set(c, { state: "GA", landlord: "Acme <Rentals>", property: "5 Elm St", noticeDays: 10 });
  T.addProblem(c, { room: "Bath", what: "Ceiling leak", severity: "urgent" });
  T.addRequest(c, { on: "2026-02-01", how: "phone" });
  const r = T.requestHtml(c, { me: "Jane Roe", today: "2026-02-10" });
  assert.match(r, /Acme &lt;Rentals&gt;/);
  assert.match(r, /Bath: Ceiling leak/);
  assert.match(r, /within 10 days of this letter, by February 20, 2026, and the urgent items right away/);
  assert.match(r, /February 1, 2026 \(phone\)/);
  assert.match(r, /O\.C\.G\.A\. § 44-7-13/);
  const i = T.inspectionHtml(c, { today: "2026-02-10" });
  assert.match(i, /housing code inspection; 5 Elm St/);
  assert.match(i, /on February 1, 2026/);
});

test("deadlines", () => {
  const c = {};
  T.set(c, { state: "CA", landlord: "Acme" });
  T.addProblem(c, { what: "Leak" });
  T.addRequest(c, { on: "2099-01-01", how: "email" });
  const e = DeadlineRules.list(c, { now: new Date("2099-01-05T12:00:00Z") }).filter(x => x.kind === "tenant-repair");
  assert.deepEqual(e.map(x => x.due), ["2099-01-31"]);
});

test("case kind: repairs", () => {
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "My landlord won't fix the mold and the leak" } }).id, "repairs");
});
