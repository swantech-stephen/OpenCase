const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../modules/trial-notebook");
const DemoCases = require("../modules/demo-cases");
const People = require("../modules/people");
const CaseBoard = require("../modules/case-board");

const demo = () => JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));

test("builds every tab from the case, or only the ones asked for", () => {
  const c = demo();
  const nb = T.build(c, { today: "2026-01-01" });
  assert.deepEqual(nb.sections.map(s => s.id), T.SECTIONS.map(s => s.id));
  assert.match(nb.title, /^Trial notebook: /);
  assert.match(nb.sections.find(s => s.id === "glance").html, /Count 1/);
  assert.match(nb.sections.find(s => s.id === "objections").html, /Hearsay/);
  assert.match(nb.sections.find(s => s.id === "dates").html, /<td>/);
  const some = T.build(c, { only: ["exhibits", "objections"] });
  assert.deepEqual(some.sections.map(s => s.id), ["exhibits", "objections"]);
});

test("gaps: claims with no elements, exhibits with no one to authenticate them, witnesses with no outline", () => {
  const c = demo();
  const before = T.gaps(c);
  assert.ok(before.some(g => g.section === "proof" && /no elements listed/.test(g.text)));
  assert.ok(before.some(g => g.section === "exhibits" && /authenticate/.test(g.text)));
  People.add(c, { name: "Quentin Thatcher", role: "Witness" });   // a name nothing in the case mentions
  assert.ok(T.gaps(c).some(g => g.section === "witnesses" && /Quentin Thatcher: no outline/.test(g.text)));
  const count = c.counts[0];
  CaseBoard.addElement(c, count.id, "The wolf entered the property");
  assert.ok(T.gaps(c).some(g => g.section === "proof" && /nothing proves "The wolf entered the property"/.test(g.text)));
});

test("the printable notebook has a cover with the gaps and one tab per section", () => {
  const html = T.html(demo(), { only: ["glance", "notes"] });
  assert.match(html, /tn-cover/);
  assert.match(html, /Still to do before trial/);
  assert.equal((html.match(/data-tab=/g) || []).length, 2);
});

test("a state case gets a note that the evidence rules may differ; federal doesn't", () => {
  const c = demo();
  c.caseInfo.jurisdiction = "GA";
  assert.match(T.build(c, { only: ["objections"] }).sections[0].html, /check your state's rules/);
  c.caseInfo.jurisdiction = "US";
  assert.doesNotMatch(T.build(c, { only: ["objections"] }).sections[0].html, /check your state's rules/);
});

test("the trial date comes from the court calendar: the next trial, or the last one", () => {
  const c = demo();
  c.clerkCalendarEvents = [{ date: "2026-03-02", type: "Trial", title: "Bench trial", time: "9:00 AM" }, { date: "2026-01-10", type: "Hearing", title: "Motion hearing" }];
  assert.equal(T.trialDate(c, "2026-01-01").date, "2026-03-02");
  assert.match(T.build(c, { only: ["glance"], today: "2026-01-01" }).sections[0].html, /2026-03-02 at 9:00 AM/);
  assert.equal(T.trialDate(c, "2026-06-01").date, "2026-03-02");
});

test("a notebook for a large case is built without looking through the whole case once per exhibit", () => {
  const c = demo();
  c.exhibits = Array.from({ length: 150 }, (_, e) => ({ id: `Exhibit ${e + 1}`, userDescription: `Letter ${e + 1}`, pages: Array.from({ length: 4 }, (_, p) => ({ rawText: `Page ${p + 1}. ` + "The contractor sent the estimate to Person " + (e % 40) + " about the repair. ".repeat(30) })) }));
  c.timeline = Array.from({ length: 800 }, (_, i) => ({ date: "2025-03-01", event: `Person ${i % 40} sent the invoice. #[Exhibit ${1 + i % 150}, Pg 1]`, status: i % 2 ? "Admitted" : "Denied" }));
  for (let i = 0; i < 40; i++) People.add(c, { name: `Person ${i}`, role: "Witness" });
  const t = Date.now();
  const nb = T.build(c, { today: "2026-01-01" });
  const html = T.html(c, { today: "2026-01-01", built: nb });
  const ms = Date.now() - t;
  assert.equal(nb.sections.length, T.SECTIONS.length);
  assert.ok(html.includes("Exhibit 150"));
  // The same list of gaps as asking for it alone
  assert.deepEqual(nb.gaps, T.gaps(c));
  // Minutes before (every person looked for on every page, for each exhibit); a wide margin for a slow machine
  assert.ok(ms < 8000, `${ms} ms`);
});
