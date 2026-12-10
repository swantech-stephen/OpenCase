// Summary judgment from the proof chart (issue #173)
const test = require("node:test");
const assert = require("node:assert/strict");
const SJ = require("../modules/summary-judgment");
const B = require("../modules/case-board");
const Docs = require("../modules/case-documents");
const { DEMO_CASES } = require("../modules/demo-cases");

const sample = () => {
  const data = JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));
  Docs.migrate(data);
  return data;
};

test("facts come from admitted and supported elements, admitted first, each with its citations", () => {
  const data = sample();
  const count = data.counts[0];
  const { card: owned } = B.addElement(data, count.id, "We owned the house");
  const { card: denied } = B.addElement(data, count.id, "They had no permission");
  const { card: bare } = B.addElement(data, count.id, "Damages");
  const admittedFact = B.addCard(data, "event", B.uidOf(data.timeline[0], "ev"));   // Admitted, cites Exhibit 1, Pg 1
  const exhibit = B.addCard(data, "exhibit", B.uidOf(Docs.exhibits(data)[1], "ex"));
  const deniedFact = B.addCard(data, "event", B.uidOf(data.timeline[2], "ev"));    // Denied
  B.connect(data, exhibit.id, owned.id, "supports");
  B.connect(data, admittedFact.id, owned.id, "proves");
  B.connect(data, deniedFact.id, denied.id, "proves");
  const note = B.addNote(data, "Ask about the deed").card;
  B.connect(data, note.id, owned.id, "supports");

  const facts = SJ.facts(data);
  assert.deepEqual(facts.map(f => f.id), [admittedFact.id, exhibit.id], "admitted first; notes and disputed elements left out");
  assert.equal(facts[0].strength, "admitted");
  assert.match(facts[0].cites[0], /^Admitted in Defendant's Answer, para\. 3$/);
  assert.ok(facts[0].cites.includes("Ex. 1, Pg 1"), "the fact's own exhibit tag becomes a citation");
  assert.ok(!/#\[/.test(facts[0].text), "tags are taken out of the text");
  assert.deepEqual(facts[1].cites, ["Ex. 2"]);
  assert.deepEqual(facts[0].elements, [{ count: "Count 1", element: "We owned the house" }]);

  const outline = SJ.outline(data, facts)[0];
  const by = t => outline.elements.find(e => e.text === t);
  assert.deepEqual(by("We owned the house").factNumbers, [1, 2]);
  assert.equal(by("We owned the house").problem, "");
  assert.match(by("They had no permission").problem, /^Disputed/);
  assert.match(by("Damages").problem, /^No proof connected/);
  assert.match(SJ.outline(data, [facts[1]])[0].elements.find(e => e.text === "We owned the house").factNumbers.join(), /^1$/, "numbers follow the chosen facts");

  assert.deepEqual(SJ.appendix(facts), ["Ex. 1, Pg 1", "Ex. 2"]);
});

test("citation tags are shortened and kept in order without repeats", () => {
  assert.deepEqual(SJ.citesIn("Signed #[Exhibit 3, Pg 2] and #[Smith Dep. 42:7] #[Exhibit 3, Pg 2]"), ["Ex. 3, Pg 2", "Smith Dep. 42:7"]);
  assert.equal(SJ.stripTags("At the house #[Exhibit 1] ."), "At the house.");
});
