// Run with: npm test
// The Actions required builder: exhibits without a description, and discovery the other side served on us that
// we have not answered, grouped by kind, with due dates and the role switch.
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../modules/get-action-items");
const { DEMO_CASES } = require("../modules/demo-cases");

const NOW = "2026-06-10";
const rog = (text, servedBy, status = "Pending", response = "", extra = {}) => ({ id: text, text, servedBy, status, response, ...extra });
const tl = (event, servedBy, status = "Pending", extra = {}) => ({ date: "Jun 1, 2026", event, servedBy, status, response: "", ...extra });
const count = (title, servedBy, answer = "") => ({ id: title, title, description: `${title} text`, servedBy, answer });

function makeCase(overrides = {}) {
  return {
    partyRole: "PLAINTIFF", exhibits: [], timeline: [], counts: [], interrogatories: [], documentRequests: [],
    ...overrides
  };
}
const groupOf = (actions, kind) => actions.find(a => a.type === "DISCOVERY_UNANSWERED" && a.kind === kind);

// --- exhibits -----------------------------------------------------------------------------------------

test("an exhibit without a description is still an action, and one with a description is not", () => {
  const data = makeCase({ exhibits: [
    { id: "Exhibit 1", userDescription: "" },
    { id: "Exhibit 2", userDescription: "Signed lease" },
    { id: "Exhibit 3", userDescription: "  ", pages: [{ sourceFile: "photo.jpg" }] }
  ] });
  const actions = A.build(data, { now: NOW });
  assert.deepEqual(actions.map(a => a.type), ["EXHIBIT_DESCRIPTION_MISSING", "EXHIBIT_DESCRIPTION_MISSING"]);
  assert.equal(actions[0].exhibitIndex, 0);
  assert.equal(actions[1].exhibitId, "Exhibit 3");
  assert.equal(actions[1].sourceFile, "photo.jpg");
  assert.equal(actions[1].title, "Add user description to Exhibit 3");
});

test("a case with nothing outstanding has no actions, and bad input gives none", () => {
  assert.deepEqual(A.build(makeCase(), { now: NOW }), []);
  assert.deepEqual(A.build(null), []);
  assert.deepEqual(A.build({}), []);
});

// --- which items are ours to answer ----------------------------------------------------------------

test("only the other side's unanswered interrogatories need our answer, grouped with a count", () => {
  const data = makeCase({ interrogatories: [
    rog("ours", "PLAINTIFF"),
    rog("theirs pending", "DEFENDANT"),
    rog("theirs answered", "DEFENDANT", "Answered", "Done"),
    rog("theirs objected", "DEFENDANT", "Objection", "Overbroad"),
    rog("theirs pending 2", "DEFENDANT")
  ] });
  const group = groupOf(A.build(data, { now: NOW }), "interrogatories");
  assert.equal(group.count, 2);
  assert.equal(group.title, "2 interrogatories need answers");
  assert.deepEqual(group.items.map(i => i.index), [1, 4]);
  assert.equal(group.draftKind, "interrogatories");
});

test("a single item reads in the singular", () => {
  const data = makeCase({ interrogatories: [rog("q", "DEFENDANT")], documentRequests: [rog("d", "DEFENDANT")] });
  const actions = A.build(data, { now: NOW });
  assert.equal(groupOf(actions, "interrogatories").title, "1 interrogatory needs an answer");
  assert.equal(groupOf(actions, "documentRequests").title, "1 request for production needs a response");
});

test("a response with no status counts as given, through PartySide", () => {
  const data = makeCase({ interrogatories: [rog("q", "DEFENDANT", undefined, "We answered this")] });
  data.interrogatories[0].status = "";
  assert.equal(groupOf(A.build(data, { now: NOW }), "interrogatories"), undefined);
});

test("requests for production are done once produced or objected to", () => {
  const data = makeCase({ documentRequests: [
    rog("a", "DEFENDANT"),
    rog("b", "DEFENDANT", "Produced"),
    rog("c", "DEFENDANT", "Objection"),
    rog("d", "PLAINTIFF")
  ] });
  const group = groupOf(A.build(data, { now: NOW }), "documentRequests");
  assert.equal(group.count, 1);
  assert.equal(group.items[0].index, 0);
  assert.equal(group.draftKind, "documentRequests");
});

test("requests for admission are the other side's timeline items that are still Pending", () => {
  const data = makeCase({ timeline: [
    tl("ours pending", "PLAINTIFF"),
    tl("theirs pending", "DEFENDANT"),
    tl("theirs admitted", "DEFENDANT", "Admitted"),
    tl("theirs denied", "DEFENDANT", "Denied"),
    tl("theirs objected", "DEFENDANT", "Objection")
  ] });
  const group = groupOf(A.build(data, { now: NOW }), "timeline");
  assert.equal(group.count, 1);
  assert.equal(group.title, "1 request for admission needs a response");
  assert.equal(group.items[0].index, 1);
  assert.equal(group.draftKind, "admissions");
});

test("counts the other side brought need our answer, and an answered count does not", () => {
  const data = makeCase({ partyRole: "DEFENDANT", counts: [
    count("Breach", "PLAINTIFF"),
    count("Fraud", "PLAINTIFF", "Denied."),
    count("Our counterclaim", "DEFENDANT")
  ] });
  const group = groupOf(A.build(data, { now: NOW, roman: n => ["", "I", "II", "III"][n] }), "counts");
  assert.equal(group.count, 1);
  assert.equal(group.title, "1 count needs an answer");
  assert.equal(group.items[0].label, "Count I – Breach");
  assert.equal(group.draftKind, null);
});

test("a plaintiff has to answer a counterclaim", () => {
  const data = makeCase({ counts: [count("Breach", "PLAINTIFF"), count("Counterclaim: nuisance", "DEFENDANT")] });
  const group = groupOf(A.build(data, { now: NOW }), "counts");
  assert.equal(group.count, 1);
  assert.equal(group.items[0].index, 1);
});

test("numbers run per side the way the lists show them", () => {
  const data = makeCase({ interrogatories: [rog("ours 1", "PLAINTIFF"), rog("theirs 1", "DEFENDANT"), rog("ours 2", "PLAINTIFF"), rog("theirs 2", "DEFENDANT")] });
  const labels = groupOf(A.build(data, { now: NOW }), "interrogatories").items.map(i => i.label);
  assert.deepEqual(labels, ["Interrogatory No. 1", "Interrogatory No. 2"]);
});

test("switching the role flips which items are ours to answer, and the data is untouched", () => {
  const data = makeCase({
    interrogatories: [rog("from plaintiff", "PLAINTIFF"), rog("from defendant", "DEFENDANT")],
    timeline: [tl("p", "PLAINTIFF"), tl("d", "DEFENDANT")]
  });
  const asPlaintiff = A.build(data, { now: NOW });
  assert.equal(groupOf(asPlaintiff, "interrogatories").items[0].index, 1);
  assert.equal(groupOf(asPlaintiff, "timeline").items[0].index, 1);

  data.partyRole = "DEFENDANT";
  const asDefendant = A.build(data, { now: NOW });
  assert.equal(groupOf(asDefendant, "interrogatories").items[0].index, 0);
  assert.equal(groupOf(asDefendant, "timeline").items[0].index, 0);
  assert.equal(data.interrogatories[0].servedBy, "PLAINTIFF");
});

test("answering an item removes it from the actions", () => {
  const data = makeCase({ interrogatories: [rog("q1", "DEFENDANT"), rog("q2", "DEFENDANT")] });
  assert.equal(groupOf(A.build(data, { now: NOW }), "interrogatories").count, 2);
  data.interrogatories[0].status = "Answered";
  data.interrogatories[0].response = "Answer";
  assert.equal(groupOf(A.build(data, { now: NOW }), "interrogatories").count, 1);
  data.interrogatories[1].status = "Objection";
  assert.equal(groupOf(A.build(data, { now: NOW }), "interrogatories"), undefined);
});

// --- due dates ---------------------------------------------------------------------------------------

test("due date is the service date plus 30 days when the case has no setting", () => {
  const data = makeCase({ interrogatories: [rog("q", "DEFENDANT", "Pending", "", { servedOn: "2026-06-01" })] });
  const item = groupOf(A.build(data, { now: NOW }), "interrogatories").items[0];
  assert.equal(item.servedOn, "2026-06-01");
  assert.equal(item.dueOn, "2026-07-01");
  assert.equal(item.daysLeft, 21);
  assert.equal(item.urgency, "later");
});

test("the response deadline comes from the case settings when there is one", () => {
  const data = makeCase({ settings: { responseDeadlineDays: 45 }, interrogatories: [rog("q", "DEFENDANT", "Pending", "", { servedOn: "2026-06-01" })] });
  assert.equal(groupOf(A.build(data, { now: NOW }), "interrogatories").items[0].dueOn, "2026-07-16");
  assert.equal(A.responseDays({ settings: { responseDeadlineDays: "21" } }), 21);
  assert.equal(A.responseDays({ settings: { responseDeadlineDays: -3 } }), 30);
  assert.equal(A.responseDays({ settings: { responseDeadlineDays: "soon" } }), 30);
  assert.equal(A.responseDays({}), 30);
});

test("overdue, due soon and later are told apart at the edges", () => {
  const served = (d) => rog("q", "DEFENDANT", "Pending", "", { servedOn: d });
  // now is Jun 10; with 30 days an item served on May 12 is due Jun 11, so one day left
  const info = (servedOn) => groupOf(A.build(makeCase({ interrogatories: [served(servedOn)] }), { now: NOW }), "interrogatories").items[0];
  assert.equal(info("2026-05-10").urgency, "overdue");   // due Jun 9
  assert.equal(info("2026-05-10").daysLeft, -1);
  assert.equal(info("2026-05-11").urgency, "soon");      // due Jun 10: today
  assert.equal(info("2026-05-11").daysLeft, 0);
  assert.equal(info("2026-05-18").daysLeft, 7);          // due Jun 17
  assert.equal(info("2026-05-18").urgency, "soon");
  assert.equal(info("2026-05-19").daysLeft, 8);
  assert.equal(info("2026-05-19").urgency, "later");
});

test("a service date in a long form, or on a Date, is read; an unreadable one is ignored", () => {
  assert.equal(A.parseDay("Jun 1, 2026"), Date.UTC(2026, 5, 1));
  assert.equal(A.parseDay("2026-06-01T15:30:00Z"), Date.UTC(2026, 5, 1));
  assert.equal(A.parseDay(new Date(2026, 5, 1)), Date.UTC(2026, 5, 1));
  assert.equal(A.parseDay("someday"), null);
  assert.equal(A.parseDay(""), null);
  assert.equal(A.parseDay(undefined), null);
  const data = makeCase({ interrogatories: [rog("q", "DEFENDANT", "Pending", "", { servedOn: "someday" })] });
  const item = groupOf(A.build(data, { now: NOW }), "interrogatories").items[0];
  assert.equal(item.dueOn, null);
  assert.equal(item.urgency, "none");
});

test("a service date for the whole set applies to items that have none of their own", () => {
  const data = makeCase({
    servedOn: { interrogatories: "2026-06-01" },
    interrogatories: [rog("own", "DEFENDANT", "Pending", "", { servedOn: "2026-05-01" }), rog("set", "DEFENDANT")]
  });
  const items = groupOf(A.build(data, { now: NOW }), "interrogatories").items;
  // May 31, 2026 is a Sunday, so that one is due Monday, June 1
  assert.deepEqual(items.map(i => i.dueOn), ["2026-06-01", "2026-07-01"]);
});

test("a due date on a weekend or court holiday moves to the next court day and says why", () => {
  const data = makeCase({ interrogatories: [
    rog("plain", "DEFENDANT", "Pending", "", { servedOn: "2026-05-25" }),   // + 30 = Wed, June 24
    rog("weekend", "DEFENDANT", "Pending", "", { servedOn: "2026-06-04" }), // + 30 = Sat, July 4 -> Mon, July 6
    rog("holiday", "DEFENDANT", "Pending", "", { servedOn: "2026-04-25" }), // + 30 = Memorial Day, May 25 -> May 26
  ] });
  const group = groupOf(A.build(data, { now: NOW }), "interrogatories");
  const byText = Object.fromEntries(group.items.map(i => [i.text, i]));
  assert.equal(byText.plain.dueOn, "2026-06-24");
  assert.equal(byText.plain.dueMovedFrom, undefined);
  assert.deepEqual([byText.weekend.dueOn, byText.weekend.dueMovedFrom, byText.weekend.dueMovedReason], ["2026-07-06", "2026-07-04", "a Saturday"]);
  assert.deepEqual([byText.holiday.dueOn, byText.holiday.dueMovedFrom, byText.holiday.dueMovedReason], ["2026-05-26", "2026-05-25", "Memorial Day"]);
  // The group's due date is its soonest item's, with the same note
  assert.deepEqual([group.dueOn, group.dueMovedFrom, group.dueMovedReason], ["2026-05-26", "2026-05-25", "Memorial Day"]);
});

test("items are sorted by soonest due, with undated items last in case order", () => {
  const data = makeCase({ interrogatories: [
    rog("undated a", "DEFENDANT"),
    rog("later", "DEFENDANT", "Pending", "", { servedOn: "2026-06-08" }),
    rog("overdue", "DEFENDANT", "Pending", "", { servedOn: "2026-04-01" }),
    rog("undated b", "DEFENDANT"),
    rog("soon", "DEFENDANT", "Pending", "", { servedOn: "2026-05-15" })
  ] });
  const items = groupOf(A.build(data, { now: NOW }), "interrogatories").items;
  assert.deepEqual(items.map(i => i.index), [2, 4, 1, 0, 3]);
  const group = groupOf(A.build(data, { now: NOW }), "interrogatories");
  assert.equal(group.overdue, 1);
  assert.equal(group.dueSoon, 1);
  assert.equal(group.dueOn, "2026-05-01");
});

test("their requests for admission come first, then groups by their soonest due date, undated groups after, and exhibits last", () => {
  const data = makeCase({
    exhibits: [{ id: "Exhibit 1", userDescription: "" }],
    interrogatories: [rog("q", "DEFENDANT", "Pending", "", { servedOn: "2026-06-05" })],
    documentRequests: [rog("d", "DEFENDANT", "Pending", "", { servedOn: "2026-05-01" })],
    timeline: [tl("t", "DEFENDANT")],
    counts: [count("Breach", "DEFENDANT")]
  });
  const actions = A.build(data, { now: NOW });
  assert.deepEqual(actions.map(a => a.kind || a.type), ["timeline", "documentRequests", "interrogatories", "counts", "EXHIBIT_DESCRIPTION_MISSING"]);
});

test("overdue requests for admission carry the deemed-admitted warning, and overdue interrogatories do not", () => {
  const data = makeCase({
    timeline: [tl("late", "DEFENDANT", "Pending", { servedOn: "2026-04-01" }), tl("on time", "DEFENDANT", "Pending", { servedOn: "2026-06-05" })],
    interrogatories: [rog("late", "DEFENDANT", "Pending", "", { servedOn: "2026-04-01" })]
  });
  const actions = A.build(data, { now: NOW });
  assert.equal(groupOf(actions, "timeline").deemedAdmittedRisk, true);
  assert.equal(groupOf(actions, "interrogatories").deemedAdmittedRisk, false);

  data.timeline[0].status = "Admitted";
  assert.equal(groupOf(A.build(data, { now: NOW }), "timeline").deemedAdmittedRisk, false);
});

test("the text shown for an item is shortened and has exhibit citations unwrapped", () => {
  const long = `Where were you? #[Exhibit 2, Pg 1] ${"word ".repeat(80)}`;
  const item = groupOf(A.build(makeCase({ interrogatories: [rog(long, "DEFENDANT")] }), { now: NOW }), "interrogatories").items[0];
  assert.ok(item.text.length <= 140);
  assert.ok(item.text.startsWith("Where were you? Exhibit 2, Pg 1"));
  assert.ok(item.text.endsWith("…"));
});

// --- the demo cases ----------------------------------------------------------------------------------

test("every demo case builds actions, and what is flagged was really served on us and not yet answered", () => {
  for (const [name, demo] of Object.entries(DEMO_CASES)) {
    const data = JSON.parse(JSON.stringify(demo.data));
    const actions = A.build(data, { now: NOW });
    const mine = data.partyRole === "DEFENDANT" ? "DEFENDANT" : "PLAINTIFF";
    for (const group of actions.filter(a => a.type === "DISCOVERY_UNANSWERED")) {
      for (const entry of group.items) {
        const item = data[group.kind][entry.index];
        assert.notEqual(item.servedBy, mine, `${name} ${group.kind} ${entry.index} is ours`);
      }
    }
  }
});

test("their requests for admission are pinned first and say when they are deemed admitted; an extension moves it (#122)", () => {
  const data = {
    partyRole: "PLAINTIFF",
    interrogatories: [{ id: "i1", text: "State x.", response: "", servedBy: "DEFENDANT", status: "Pending", servedOn: "2026-01-01" }],
    timeline: [{ date: "2026-01-01", event: "Plaintiff signed the lease.", status: "Pending", servedBy: "DEFENDANT", servedOn: "2026-03-02" }]
  };
  let groups = A.build(data, { now: "2026-03-10" });
  assert.equal(groups[0].kind, "timeline");          // pinned above the overdue interrogatories
  assert.equal(groups[0].deemedOn, "2026-04-01");
  data.timeline[0].extendedTo = "2026-04-15";
  groups = A.build(data, { now: "2026-03-10" });
  assert.equal(groups[0].deemedOn, "2026-04-15");
  assert.equal(groups[0].items[0].extended, true);
});

test("our unanswered requests for admission become deemed admitted once the day passes (#122)", () => {
  const data = {
    partyRole: "PLAINTIFF",
    timeline: [
      { date: "2026-01-01", event: "Defendant received the notice.", status: "Pending", servedBy: "PLAINTIFF", servedOn: "2026-02-02" },
      { date: "2026-01-05", event: "Defendant kept the deposit.", status: "Denied", servedBy: "PLAINTIFF", servedOn: "2026-02-02" },
      { date: "2026-01-06", event: "A fact never served.", status: "Pending", servedBy: "PLAINTIFF" }
    ]
  };
  assert.equal(A.deemedAdmissions(data, { today: A.parseDay("2026-03-01") }), null);   // due Mar 4
  const g = A.deemedAdmissions(data, { today: A.parseDay("2026-03-05") });
  assert.equal(g.type, "DEEMED_ADMITTED");
  assert.deepEqual(g.items.map(i => [i.index, i.dueOn]), [[0, "2026-03-04"]]);
  assert.ok(A.build(data, { now: "2026-03-05" }).some(x => x.type === "DEEMED_ADMITTED"));
  assert.match(A.deemedResponse("2026-03-04"), /^Deemed admitted: no answer or objection was served by Mar 4, 2026 \(O\.C\.G\.A\. § 9-11-36\(a\)\(2\)\)\.$/);
});
