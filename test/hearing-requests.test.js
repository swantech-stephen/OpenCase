const test = require("node:test");
const assert = require("node:assert");
const H = require("../modules/hearing-requests");

test("rules: Georgia's Rule 6.3 request, federal 14-day notice, other states point to the local rule", () => {
  assert.equal(H.rule({ caseInfo: { jurisdiction: "GA" } }).request, "Uniform Superior Court Rule 6.3");
  const us = H.rule({ caseInfo: { jurisdiction: "US" } });
  assert.equal(us.notice, "Fed. R. Civ. P. 6(c)(1)");
  assert.equal(us.noticeDays, 14);
  const zz = H.rule({ caseInfo: { jurisdiction: "ZZ" } });
  assert.equal(zz.request, "");
  assert.match(zz.note, /local rules/);
});

test("motions come from the drafts, once each, without proposed orders", () => {
  const c = { drafts: [{ title: "Motion to Compel" }, { title: "motion to compel" }, { title: "Proposed order: Motion to Compel" }, { title: "Brief" }] };
  assert.deepEqual(H.motions(c), ["Motion to Compel"]);
});

test("add, set the hearing on the calendar, move it, and the checklist and notice follow", () => {
  const c = { caseInfo: { jurisdiction: "US" } };
  assert.match(H.add(c, {}).error, /Name the motion/);
  const { request: r } = H.add(c, { motion: "Motion to Compel", reason: "the records are disputed", filedOn: "2026-03-01" }, { now: "2026-03-02", id: "hr1" });
  assert.equal(r.status, "Draft");
  assert.match(H.requestHtml(c, r, { we: "Ann Lee" }), /Plaintiff Ann Lee respectfully requests oral argument, under Fed\. R\. Civ\. P\. 78, on the Motion to Compel, filed 2026-03-01/);
  assert.equal(H.noticeHtml(c, r), "");
  assert.match(H.setHearing(c, "hr1", { date: "bad" }).error, /date/);
  H.setHearing(c, "hr1", { date: "2026-04-20", time: "09:30", location: "Courtroom 4" });
  assert.equal(r.status, "Set");
  assert.deepEqual(c.clerkCalendarEvents.map(e => [e.date, e.type, e.title]), [["2026-04-20", "Hearing", "Hearing: Motion to Compel"]]);
  assert.equal(H.noticeBy(c, r), "2026-04-06");
  assert.match(H.noticeHtml(c, r), /will be heard before the Court on 2026-04-20 at 09:30, at Courtroom 4/);
  const late = H.checklist(c, r, { now: "2026-04-10" }).find(x => x.id === "notice");
  assert.equal(late.late, true);
  assert.deepEqual(H.due(c, { now: "2026-04-10" }).map(x => x.id), ["hr1"]);
  H.update(c, "hr1", { noticeServedOn: "2026-04-01" });
  assert.equal(H.due(c, { now: "2026-04-10" }).length, 0);
  H.setHearing(c, "hr1", { date: "2026-05-01" });
  assert.equal(c.clerkCalendarEvents.length, 1);
  assert.deepEqual([c.clerkCalendarEvents[0].date, c.clerkCalendarEvents[0].originalDate], ["2026-05-01", "2026-04-20"]);
  // Hearing prep sees it
  const HP = require("../modules/hearing-prep");
  assert.equal(HP.hearings(c, { today: "2026-04-10" })[0].title, "Hearing: Motion to Compel");
  assert.ok(H.remove(c, "hr1"));
});
