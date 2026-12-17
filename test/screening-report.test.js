const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/screening-report");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and entries", () => {
  const c = {};
  assert.ok(S.set(c, { purpose: "date" }).error);
  assert.ok(S.set(c, { noticeOn: "soon" }).error);
  assert.ok(S.addItem(c, {}).error);
  assert.ok(S.addItem(c, { what: "X", problem: "bad" }).error);
  const i = S.addItem(c, { what: "Eviction, 2019" }).item;
  assert.strictEqual(i.problem, "other");
  assert.ok(S.addEvent(c, { date: "no" }).error);
  assert.ok(S.remove(c, "nope").error);
  S.remove(c, i.id);
  assert.strictEqual(S.read(c).items.length, 0);
});

test("dates: free copy, 30 or 45 days, 5 business days, the limit", () => {
  const c = {};
  S.set(c, { noticeOn: "2099-01-05", disputeSentOn: "2099-01-10" });
  let d = S.dates(c);
  assert.strictEqual(d.freeReportBy, "2099-03-06");
  assert.strictEqual(d.investigateBy, "2099-02-09");
  assert.strictEqual(d.extended, false);
  assert.strictEqual(d.countedFromSent, true);
  assert.strictEqual(d.resultsBy, "2099-02-16"); // Mon Feb 9 2099 + 5 business days
  assert.strictEqual(d.limitBy, "2101-01-05");
  S.set(c, { disputeReceivedOn: "2099-01-14", moreInfoOn: "2099-01-20", reportRequestedOn: "2099-01-06" });
  d = S.dates(c);
  assert.strictEqual(d.investigateBy, "2099-02-28");
  assert.strictEqual(d.extended, true);
  assert.strictEqual(d.freeReportBy, "");
  S.set(c, { moreInfoOn: "2099-03-30" });
  assert.strictEqual(S.dates(c).extended, false);
});

test("warnings, drafts and deadlines", () => {
  const c = {};
  S.set(c, { purpose: "job", user: "Acme Corp", company: "CheckFast", noticeOn: "2099-01-05", preAdverseOn: "2099-01-03" });
  S.addItem(c, { what: "Theft conviction, Dade County", problem: "notme", fix: "Not my record; different date of birth" });
  S.addItem(c, { what: "Arrest 2085", problem: "old" });
  const w = S.warnings(c, { today: "2099-01-06" }).join(" ");
  assert.match(w, /date of birth/); assert.match(w, /7 years/); assert.match(w, /employer must give you the report/); assert.match(w, /not legal advice/);
  assert.match(S.disputeHtml(c, { name: "Pat" }), /Theft conviction, Dade County/);
  assert.match(S.disputeHtml(c, {}), /1681i/);
  assert.match(S.requestHtml(c, {}), /1681j\(b\)/);
  assert.match(S.userHtml(c, {}), /Acme Corp/);
  assert.ok(!S.disputeHtml({ screeningReport: { company: "<i>x</i>" } }, {}).includes("<i>x"));
  const ids = DeadlineRules.list(c, { now: "2099-01-06" }).map(x => x.id);
  assert.ok(ids.includes("srp-report")); assert.ok(ids.includes("srp-limit"));
});
