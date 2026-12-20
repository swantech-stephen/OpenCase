// Repairs phone app (#1180): problems with a phone key, visits after a report, the timeline of days open, the
// inbox line and the app's settings.
const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/tenant-repairs");
const CA = require("../modules/companion-apps");

test("a problem from the phone, its report and visits; days open and fixed", () => {
  const c = {};
  const a = T.addProblem(c, { room: "Bathroom", what: "Leak under the sink", startedOn: "2026-02-20", key: "r-abc123", source: "phone", exhibitIds: ["3"] });
  assert.strictEqual(a.problem.id, "P1");
  const again = T.addProblem(c, { what: "Leak under the sink", key: "r-abc123", exhibitIds: ["4"] });
  assert.ok(again.duplicate, "sent twice, it's one problem");
  assert.deepStrictEqual(T.findProblem(c, "r-abc123").exhibitIds, ["3", "4"]);
  assert.strictEqual(T.findProblem(c, "P1").what, "Leak under the sink");
  T.addRequest(c, { on: "2026-03-01", how: "text", problemIds: ["P1"], source: "phone" });
  assert.match(T.addVisit(c, "r-abc123", { on: "bad" }).error, /Which day/);
  T.addVisit(c, "r-abc123", { on: "2026-03-08", result: "still", note: "Plumber looked, didn't fix" });
  let tl = T.timeline(c, { today: "2026-03-11" })[0];
  assert.deepStrictEqual([tl.firstReported, tl.reports, tl.visits, tl.open, tl.daysOpen, tl.since], ["2026-03-01", 1, 1, true, 10, "reported"]);
  assert.match(T.requestHtml(c, {}), /Since then: Leak under the sink was still broken on/);
  T.addVisit(c, "P1", { on: "2026-03-15", result: "fixed" });
  tl = T.timeline(c, { today: "2026-04-01" })[0];
  assert.deepStrictEqual([tl.open, tl.fixedOn, tl.daysOpen], [false, "2026-03-15", 14]);
  T.addVisit(c, "P1", { on: "2026-03-20", result: "still", note: "Leaking again" });
  assert.strictEqual(T.findProblem(c, "P1").fixedOn, "", "broken again after it was fixed");
  assert.match(T.addVisit(c, "P9", { on: "2026-03-01" }).error, /No problem P9/);
});

test("inbox lines and the app's settings", () => {
  assert.strictEqual(CA.repairLine({ meta: { entry: "problem", room: "Kitchen", what: "No heat", severity: "urgent", startedOn: "2026-01-02" } }), "New problem: Kitchen: No heat (urgent), since 2026-01-02");
  assert.strictEqual(CA.repairLine({ meta: { entry: "report", what: "No heat", on: "2026-01-03", how: "portal" } }), "Reported No heat on 2026-01-03 (online portal)");
  assert.strictEqual(CA.repairLine({ meta: { entry: "visit", what: "No heat", on: "2026-01-09", result: "partly" } }), "2026-01-09: No heat partly fixed");
  const cfg = CA.cleanConfig("repairs", { problems: [{ id: "P1", what: "Leak", room: "Bath", key: "r-abc123" }, { id: "bad", what: "x" }, { id: "P2", what: "Mold", key: "<x>" }] });
  assert.deepStrictEqual(cfg, { problems: [{ id: "P1", what: "Leak", room: "Bath", key: "r-abc123" }, { id: "P2", what: "Mold", room: "" }] });
  assert.ok(CA.find("repairs") && CA.scripts().includes("companion-repairs.js"));
});
