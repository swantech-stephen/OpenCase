const test = require("node:test");
const assert = require("node:assert");
const Experts = require("../modules/experts");
const CaseBoard = require("../modules/case-board");
const DeadlineRules = require("../modules/deadline-rules");

const base = () => ({ partyRole: "PLAINTIFF", caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Ray" }, counts: [{ id: "c1", title: "Negligence" }], timeline: [], exhibits: [], people: [] });

test("save adds the person as an Expert, then updates the same record", () => {
  const cd = base();
  const a = Experts.save(cd, { name: "Dr. Kay Moss", side: "theirs", field: "Accident reconstruction", opinions: "1. Speed was 25 mph\n2. Ann braked late", reliedOn: "Police report\nPhotos" });
  assert.equal(a.expert.id, "X1");
  assert.equal(cd.people[0].role, "Expert");
  assert.equal(a.expert.opinions.length, 2);
  assert.equal(a.expert.opinions[0].text, "Speed was 25 mph");
  const b = Experts.save(cd, { name: "Dr. Kay Moss", feeRate: "$500/hour" });
  assert.equal(b.expert.id, "X1");
  assert.equal(Experts.list(cd).length, 1);
  assert.equal(b.expert.feeRate, "$500/hour");
  assert.ok(Experts.save(cd, {}).error);
});

test("gaps and disclosure deadlines in the deadline engine", () => {
  const cd = base();
  Experts.save(cd, { name: "Dr. Lee Park", field: "Medicine" });
  Experts.setDeadlines(cd, { ours: "2026-03-01", theirs: "2026-04-01", source: "Scheduling order, para. 4" });
  const gaps = Experts.gaps(cd, "2026-03-05").map(g => g.text).join(" | ");
  assert.match(gaps, /no report/);
  assert.match(gaps, /no CV/);
  assert.match(gaps, /not disclosed, and disclosures were due 2026-03-01/);
  const d = DeadlineRules.list(cd, { now: new Date("2026-02-01T12:00:00Z") }).filter(x => x.kind === "expert");
  assert.deepEqual(d.map(x => x.title), ["Our expert disclosures", "Their expert disclosures due"]);
  assert.equal(d[0].rule, "Scheduling order, para. 4");
  Experts.save(cd, { id: "X1", disclosedOn: "2026-02-20" });
  assert.equal(DeadlineRules.list(cd, { now: new Date("2026-02-01T12:00:00Z") }).find(x => x.id === "expert-ours").done, true);
});

test("opinions link to claim elements on the board; theirs contradict", () => {
  const cd = base();
  const el = CaseBoard.addElement(cd, "c1", "The breach caused the injury");
  const elId = (el.element || el).id;
  Experts.save(cd, { name: "Dr. Kay Moss", side: "theirs", opinions: [{ text: "The injury predates the crash", elements: [elId] }] });
  const out = Experts.linkOpinions(cd, "X1");
  assert.equal(out.linked, 1);
  const link = cd.board.links.find(l => l.from === out.card.id);
  assert.equal(link.type, "contradicts");
  assert.match(link.note, /predates the crash/);
});

test("prep card lists opinions, reliance and earlier testimony", () => {
  const cd = base();
  cd.exhibits = [{ id: "Exhibit 1", uid: "u1", deposition: { witness: "Kay Moss", date: "2024-05-01" }, pages: [] },
    { id: "Exhibit 2", uid: "u2", pages: [{ rawText: "As Dr. Kay Moss testified in Smith v. Jones..." }] }];
  Experts.save(cd, { name: "Kay Moss", side: "theirs", opinions: "Speed was 25 mph", reliedOn: "Police report" });
  const html = Experts.prepCardHtml(cd, "X1");
  assert.match(html, /Speed was 25 mph/);
  assert.match(html, /Police report/);
  assert.match(html, /Transcript Exhibit 1 \(2024-05-01\)/);
  assert.match(html, /Exhibit 2, pages 1 names them/);
});

test("dates read from a report in the usual written forms are kept", () => {
  const c = {};
  const d = Experts.setDeadlines(c, { ours: "March 3, 2026", theirs: "4/15/2026", rebuttal: "1st May 2026" });
  assert.deepStrictEqual([d.ours, d.theirs, d.rebuttal], ["2026-03-03", "2026-04-15", "2026-05-01"]);
  assert.strictEqual(Experts.setDeadlines(c, { ours: "sometime in spring" }).ours, "");
  assert.strictEqual(Experts.setDeadlines(c, { ours: "2026-13-01" }).ours, "");
});

test("earlier testimony matches the expert's name or alias as whole words only", () => {
  const cd = base();
  cd.exhibits = [{ id: "Exhibit 1", uid: "u1", deposition: { witness: "Allen Price", date: "2024-01-01" }, pages: [] },
    { id: "Exhibit 2", uid: "u2", deposition: { witness: "Dr. Al Moss (Vol. 2)", date: "2024-02-01" }, pages: [] }];
  const { expert } = Experts.save(cd, { name: "Kay Moss", side: "theirs" });
  const person = cd.people.find(p => p.id === expert.personId);
  person.aliases = ["Al Moss", "", " "];
  const t = Experts.earlierTestimony(cd, expert);
  assert.deepStrictEqual(t.transcripts.map(x => x.label), ["Exhibit 2"]);
  person.aliases = ["Al"];
  assert.deepStrictEqual(Experts.earlierTestimony(cd, expert).transcripts.map(x => x.label), ["Exhibit 2"]);
});
