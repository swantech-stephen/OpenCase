const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../modules/unavailable-dates");
const DeadlineRules = require("../modules/deadline-rules");

const base = () => ({
  partyRole: "PLAINTIFF",
  caseInfo: { plaintiff: "Pat Doe" },
  clerkCalendarEvents: [
    { date: "2027-03-04", type: "Hearing", title: "Hearing on motion to compel" },
    { date: "2027-03-20", type: "Event", title: "Deposition of the manager" },
    { date: "2027-03-05", type: "Deadline", title: "Reply brief due" },
    { date: "2027-04-10", type: "Hearing", title: "Status conference" }
  ]
});

test("adds, orders, swaps reversed ranges and removes", () => {
  const c = base();
  assert.equal(U.add(c, { from: "nope" }), null);
  const b = U.add(c, { from: "2027-03-22", to: "2027-03-18", reason: "work trip" });
  const a = U.add(c, { from: "2027-03-03", to: "2027-03-06" });
  assert.deepEqual(U.list(c).map(r => [r.from, r.to]), [["2027-03-03", "2027-03-06"], ["2027-03-18", "2027-03-22"]]);
  assert.equal(U.covering(c, "2027-03-20").id, b.id);
  assert.equal(U.covering(c, "2027-03-07"), null);
  assert.ok(U.remove(c, a.id));
  assert.equal(U.remove(c, a.id), false);
  assert.equal(U.list(c).length, 1);
});

test("flags hearings, depositions and deadlines that land on an unavailable date", () => {
  const c = base();
  U.add(c, { from: "2027-03-03", to: "2027-03-06" });
  U.add(c, { from: "2027-03-20" });
  const got = U.conflicts(c, { today: "2027-03-01" });
  assert.deepEqual(got.map(x => [x.kind, x.date]), [["hearing", "2027-03-04"], ["deadline", "2027-03-05"], ["deposition", "2027-03-20"]]);
  assert.match(got[0].advice, /reset/);
  assert.match(got[2].advice, /move the deposition/);
  assert.deepEqual(U.conflicts(c, { today: "2027-03-10" }).map(x => x.kind), ["deposition"]);
});

test("the deadline list carries the note", () => {
  const c = base();
  U.add(c, { from: "2027-03-05" });
  const d = DeadlineRules.list(c, { now: "2027-03-01" }).find(x => x.title === "Reply brief due");
  assert.equal(d.unavailable.from, "2027-03-05");
  assert.match(d.unavailableNote, /unavailable on March 5, 2027/);
  assert.ok(!DeadlineRules.list(base(), { now: "2027-03-01" }).some(x => x.unavailable));
});

test("the paragraph lists dates, keeps reasons private and skips past ones", () => {
  const c = base();
  assert.match(U.paragraph(c), /not aware of any dates/);
  U.add(c, { from: "2027-01-02", reason: "past" });
  U.add(c, { from: "2027-03-03", to: "2027-03-06", reason: "surgery" });
  U.add(c, { from: "2027-05-01", reason: "son's graduation" });
  const p = U.paragraph(c, { today: "2027-02-01", party: "Plaintiff Pat Doe" });
  assert.equal(p, "Plaintiff Pat Doe is unavailable on the following dates: March 3, 2027 through March 6, 2027 and May 1, 2027. Plaintiff Pat Doe asks that hearings, depositions and other scheduled matters be set on other dates where possible.");
  assert.doesNotMatch(p, /surgery|graduation|January/);
  assert.match(U.paragraph(c, { today: "2027-02-01" }), /^I am unavailable .*I ask that/);
});
