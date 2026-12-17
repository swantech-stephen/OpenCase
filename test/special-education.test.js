const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/special-education");

test("evaluation deadline from consent, with the state's number when entered", () => {
  const c = {};
  assert.ok(!S.set(c, { state: "TX", child: "J.D.", consentOn: "2026-10-01" }).error);
  assert.strictEqual(S.dates(c).evalBy, "2026-11-30");
  S.set(c, { evalDays: 45 });
  assert.strictEqual(S.dates(c).evalBy, "2026-11-15");
  assert.match(S.warnings(c, { today: "2026-12-17" }).join(" "), /school days/);
});

test("records, annual review, reevaluation and complaint windows", () => {
  const c = {}; S.set(c, { recordsAskedOn: "2026-12-01", lastIepOn: "2026-03-15", lastEvalOn: "2024-04-01", decisionOn: "2026-12-01", plan: "504" });
  const d = S.dates(c);
  assert.strictEqual(d.recordsBy, "2027-01-15");
  assert.strictEqual(d.annualReviewBy, "2027-03-15");
  assert.strictEqual(d.reevalBy, "2027-04-01");
  assert.strictEqual(d.ocrUntil, "2027-05-30");
  assert.strictEqual(d.dueProcessUntil, "2028-12-01");
  const ids = S.deadlineEntries(c, { today: "2026-12-17" }).map(e => e.id);
  assert.deepStrictEqual(ids, ["sped-records", "sped-annual", "sped-ocr"]);
  S.set(c, { plan: "iep" });
  assert.ok(!S.deadlineEntries(c, { today: "2026-12-17" }).some(e => e.id === "sped-ocr"));
});

test("log adds in date order and removes; validation", () => {
  const c = {};
  S.addLog(c, { date: "2026-12-05", kind: "call", note: "Coordinator said testing starts Monday" });
  const a = S.addLog(c, { date: "2026-11-20", kind: "meeting", note: "Team meeting" }).entry;
  assert.deepStrictEqual(S.read(c).log.map(x => x.date), ["2026-11-20", "2026-12-05"]);
  assert.ok(S.removeLog(c, a.id).ok);
  assert.ok(S.addLog(c, { date: "yesterday", note: "x" }).error);
  assert.ok(S.addLog(c, { date: "2026-12-01" }).error);
  assert.ok(S.set(c, { plan: "magic" }).error);
});

test("drafts name the child and school, and the outline carries the timeline", () => {
  const c = {}; S.set(c, { child: "J.D.", school: "Oak Elementary", grade: "3", concerns: "reading well below grade level", evalRequestedOn: "2026-09-01", decisionOn: "2026-10-01" });
  S.addLog(c, { date: "2026-09-15", kind: "email", note: "School acknowledged the request" });
  assert.match(S.evalRequestHtml(c), /Oak Elementary[\s\S]*J\.D\.[\s\S]*reading well below/);
  assert.match(S.recordsRequestHtml(c), /45 days/);
  assert.match(S.disagreeHtml(c), /October 1, 2026/);
  const o = S.complaintOutlineHtml(c);
  assert.ok(o.indexOf("2026-09-01") < o.indexOf("2026-09-15") && o.indexOf("2026-09-15") < o.indexOf("2026-10-01"));
});
