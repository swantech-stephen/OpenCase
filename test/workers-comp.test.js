const test = require("node:test");
const assert = require("node:assert");
const W = require("../modules/workers-comp");
const DeadlineRules = require("../modules/deadline-rules");

test("validation", () => {
  const c = {};
  assert.match(W.set(c, { state: "ZZ" }).error, /State/);
  assert.match(W.set(c, { reportedHow: "smoke" }).error, /written or verbal/);
  assert.match(W.set(c, { injuredOn: "Monday" }).error, /injuredOn/);
  assert.match(W.set(c, { weeklyWage: "lots" }).error, /Weekly wage/);
  assert.match(W.addVisit(c, {}).error, /Visit date/);
  assert.match(W.addVisit(c, { on: "2026-01-01", nextOn: "soon" }).error, /Next appointment/);
  assert.match(W.addCheck(c, { on: "x" }).error, /Check date/);
  assert.match(W.addCheck(c, { on: "2026-01-01", amount: "?" }).error, /Amount/);
});

test("deadlines by state", () => {
  const c = {};
  W.set(c, { state: "GA", injuredOn: "2026-02-10" });
  assert.deepEqual(W.dates(c), { noticeBy: "2026-03-12", claimBy: "2027-02-10", decisionBy: "", lastMedical: "", lastCheck: "" });
  W.addVisit(c, { on: "2026-08-01" });
  W.addVisit(c, { on: "2026-09-01", authorized: false });
  W.addCheck(c, { on: "2026-03-01", amount: "500" });
  assert.equal(W.dates(c).lastMedical, "2026-08-01");
  assert.equal(W.dates(c).claimBy, "2028-03-01", "2 years from the last check");
  W.set(c, { state: "FL" });
  assert.equal(W.dates(c).claimBy, "2028-02-10");
  W.set(c, { state: "CA", claimFiledOn: "2026-02-20" });
  assert.equal(W.dates(c).decisionBy, "2026-05-21");
  assert.equal(W.totals(c).paid, 50000);
});

test("warnings", () => {
  const c = {};
  W.set(c, { state: "TX", injuredOn: "2026-05-01", reportedOn: "2026-06-15", reportedHow: "verbal", weeklyWage: "900" });
  W.addVisit(c, { on: "2026-05-02", nextOn: "2026-05-20", authorized: false });
  W.addCheck(c, { on: "2026-06-01", amount: "600" });
  const w = W.warnings(c, { today: "2026-07-01" }).join(" | ");
  assert.match(w, /after 2026-05-31/);
  assert.match(w, /verbal report/);
  assert.match(w, /File the claim \(DWC Form-041\)[\s\S]*by May 1, 2027/);
  assert.match(w, /No check logged since 2026-06-01/);
  assert.match(w, /appointment on 2026-05-20/);
  assert.match(w, /didn't authorize/);
  assert.match(w, /about \$600\.00/);
  W.set(c, { deniedOn: "2026-06-20" });
  assert.match(W.warnings(c).join(), /ask the Division of Workers' Compensation \(TDI-DWC\) for a hearing/);
});

test("drafts, deadlines and case kind", () => {
  const c = {};
  W.set(c, { state: "CA", injuredOn: "2099-01-02", how: "lifting boxes <heavy>", bodyParts: "lower back", employer: "Acme", insurer: "Big Ins", claimFiledOn: "2099-01-10" });
  W.addVisit(c, { on: "2099-01-03", provider: "Dr. A", restrictions: "no lifting over 10 lbs" });
  assert.match(W.noticeHtml(c), /January 2, 2099: lifting boxes &lt;heavy&gt;\. I hurt my lower back/);
  assert.match(W.fileRequestHtml(c), /Big Ins[\s\S]*employer Acme/);
  assert.match(W.hearingOutlineHtml(c), /no lifting over 10 lbs/);
  const e = DeadlineRules.list(c, { now: new Date("2099-01-05T12:00:00Z") }).filter(x => x.kind === "workers-comp");
  assert.deepEqual(e.map(x => x.id).sort(), ["wc-decision", "wc-notice"]);
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "I got hurt at work and workers comp denied my claim" } }).id, "workcomp");
});
