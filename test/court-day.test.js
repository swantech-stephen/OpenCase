// Court day checklist (#557): copies from the trial exhibit list, the hearing's papers and the logistics
const test = require("node:test");
const assert = require("node:assert/strict");
const CourtDay = require("../modules/court-day");
const TrialExhibits = require("../modules/trial-exhibits");
const ProductionExport = require("../modules/production-export");
const HearingPrep = require("../modules/hearing-prep");

function demo() {
  return {
    partyRole: "PLAINTIFF",
    caseInfo: { plaintiff: "Ann Doe", defendant: "Acme Co.; Bo Ray", court: "Superior Court" },
    exhibits: [{ id: "Exhibit 1", userDescription: "Lease", pages: [] }, { id: "Exhibit 2", userDescription: "Photos", pages: [] }],
    drafts: [{ title: "Motion to Compel Discovery", html: "" }, { title: "Letter to Bob", html: "" }],
    clerkCalendarEvents: [
      { date: "2099-03-02", time: "09:00", title: "Jury trial", type: "Trial", location: "Courtroom 4B, 100 Main St" },
      { date: "2099-01-10", time: "13:30", title: "Hearing on motion to compel", type: "Hearing" }
    ],
    people: [{ id: "p1", name: "Bea", role: "Witness", aliases: [] }]
  };
}

test("a trial lists each trial exhibit with copies for the judge, each other side, the witness and you", () => {
  const c = demo();
  TrialExhibits.set(c, (c.exhibits).map(ex => ProductionExport.keyOf(ex)));
  const before = JSON.stringify(c);
  const trial = HearingPrep.hearings(c).find(h => h.type === "Trial");
  const list = CourtDay.build(c, trial);
  assert.equal(JSON.stringify(c), before, "building the list doesn't change the case");
  assert.ok(list.trial);
  assert.equal(list.arriveBy, "08:00");
  assert.equal(list.copies.count, 5);
  const ex = list.sections.find(s => s.id === "exhibits").items;
  assert.equal(ex[0].text, "P-1: Lease");
  assert.match(ex[0].detail, /Original, plus 5 copies \(the judge, other side 1, other side 2, the witness, you\)/);
  assert.match(ex[2].text, /Trial exhibit list, 5 copies/);
  const papers = list.sections.find(s => s.id === "papers").items.map(i => i.text);
  assert.ok(papers.includes("Your question outline for each witness"));
  assert.match(list.sections[0].items[0].text, /Courtroom 4B/);
});

test("a hearing brings its motion and the hearing prep exhibits, and ticks are kept", () => {
  const c = demo();
  const h = HearingPrep.hearings(c).find(x => x.type === "Hearing");
  HearingPrep.save(c, h, { argument: {}, questions: [], exhibits: [{ ref: "#[Exhibit 2]", why: "Shows the damage" }], reminders: [] });
  let list = CourtDay.build(c, h);
  assert.equal(list.trial, false);
  assert.equal(list.arriveBy, "13:00");
  const ex = list.sections.find(s => s.id === "exhibits").items;
  assert.equal(ex[0].text, "Exhibit 2: Photos");
  assert.match(ex[0].detail, /^4 copies .*Shows the damage/);
  const papers = list.sections.find(s => s.id === "papers").items.map(i => i.text);
  assert.ok(papers.includes("Motion to Compel Discovery"));
  assert.ok(!papers.includes("Letter to Bob"));
  assert.ok(papers.includes("Your hearing prep cards"));
  CourtDay.setCheck(c, h, list.sections[0].items[2].id, true);
  list = CourtDay.build(c, h);
  assert.equal(list.checked, 1);
  assert.match(CourtDay.text(list), /\[x\] Photo ID/);
  assert.match(CourtDay.html(list), /☑ Photo ID/);
  CourtDay.setCheck(c, h, list.sections[0].items[2].id, false);
  assert.equal(CourtDay.build(c, h).checked, 0);
});

test("no trial exhibits yet says to pick them", () => {
  const c = demo();
  const list = CourtDay.build(c, HearingPrep.hearings(c)[1]);
  assert.match(list.sections.find(s => s.id === "exhibits").items[0].text, /Pick and number your trial exhibits/);
});
