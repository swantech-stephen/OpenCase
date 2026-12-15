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

test("an admitted fact's citation reads naturally whatever the response says", () => {
  const data = sample();
  const count = data.counts[0];
  const { card: el } = B.addElement(data, count.id, "Element");
  const fact = i => B.addCard(data, "event", B.uidOf(data.timeline[i], "ev"));
  data.timeline[0].response = "";
  data.timeline[1].response = "Defendant agrees he knocked. #[Exhibit 2]";
  const a = fact(0), b = fact(1);
  B.connect(data, a.id, el.id, "proves");
  B.connect(data, b.id, el.id, "proves");
  const facts = SJ.facts(data);
  assert.equal(facts.find(f => f.id === a.id).cites[0], "Admitted in the other side's response");
  const fb = facts.find(f => f.id === b.id);
  assert.equal(fb.cites[0], "Admitted: Defendant agrees he knocked");
  assert.ok(fb.cites.includes("Ex. 2"), "the response's own citation is kept");
});

test("an exhibit linked to certain pages cites them; a discovery answer cites the response", () => {
  const data = sample();
  const count = data.counts[0];
  const { card: el } = B.addElement(data, count.id, "Element");
  const ex = B.addCard(data, "exhibit", B.uidOf(Docs.exhibits(data)[0], "ex"));
  B.connect(data, ex.id, el.id, "proves", { pages: [2, 3, 4] });
  const item = data.interrogatories[0];
  item.response = "I saw it happen. #[Exhibit 1, Pg 2]";
  B.catalog(data);
  const q = B.addCard(data, "interrogatory", item.id);
  B.connect(data, q.id, el.id, "supports");
  const facts = SJ.facts(data);
  assert.match(facts.find(f => f.id === ex.id).cites[0], /^Ex\. 1, (Pg|pp?\.?|Pgs?) ?2/);
  const fq = facts.find(f => f.id === q.id);
  assert.equal(fq.text, "I saw it happen.");
  assert.match(fq.cites[0], /^Resp\. to Interrog\. \d+$/);
  assert.ok(fq.cites.includes("Ex. 1, Pg 2"));
});

test("a fact used for two claims is listed once with both elements; supported facts go by date", () => {
  const data = sample();
  if (data.counts.length < 2) data.counts.push({ id: "c2", title: "Second claim" });
  const { card: e1 } = B.addElement(data, data.counts[0].id, "First element");
  const { card: e2 } = B.addElement(data, data.counts[1].id, "Second element");
  data.timeline[4].status = "Pending";
  data.timeline[5].status = "Pending";
  const later = B.addCard(data, "event", B.uidOf(data.timeline[5], "ev"));
  const earlier = B.addCard(data, "event", B.uidOf(data.timeline[4], "ev"));
  B.connect(data, later.id, e1.id, "proves");
  B.connect(data, earlier.id, e1.id, "proves");
  B.connect(data, later.id, e2.id, "proves");
  const facts = SJ.facts(data);
  const ids = facts.map(f => f.id);
  assert.equal(ids.filter(i => i === later.id).length, 1);
  assert.deepEqual(facts.find(f => f.id === later.id).elements.map(e => e.count), ["Count 1", "Count 2"]);
  if (Date.parse(data.timeline[4].date) < Date.parse(data.timeline[5].date)) assert.ok(ids.indexOf(earlier.id) < ids.indexOf(later.id));
  // An element whose facts weren't chosen says so
  const outline = SJ.outline(data, []);
  assert.match(outline[0].elements.find(e => e.text === "First element").problem, /None of its facts is in the statement/);
});

test("the appendix sorts exhibits by number, not as text", () => {
  assert.deepEqual(SJ.appendix([{ cites: ["Ex. 10", "Admitted", "Ex. 2, Pg 1"] }, { cites: ["Ex. 2, Pg 1", "Ex. 1"] }]), ["Ex. 1", "Ex. 2, Pg 1", "Ex. 10"]);
  assert.deepEqual(SJ.appendix(null), []);
  assert.equal(SJ.shortCite(" exhibit 4, Pg 2 "), "Ex. 4, Pg 2");
  assert.equal(SJ.shortCite("Smith Dep. 3:4"), "Smith Dep. 3:4");
});
