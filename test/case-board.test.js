const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../modules/case-board");
const { DEMO_CASES } = require("../modules/demo-cases");

const sample = () => {
  const data = JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));
  require("../modules/case-documents").migrate(data);
  return data;
};

test("the catalog lists the case's items with lasting keys", () => {
  const data = sample();
  const items = B.catalog(data);
  assert.ok(items.some(i => i.type === "count" && i.label === "Count 1"));
  const fact = items.find(i => i.type === "event");
  assert.equal(fact.label.startsWith("Fact 1"), true);
  assert.equal(data.timeline[0].uid, fact.key, "a chronology item gets a uid");
  assert.ok(!/#\[/.test(fact.title), "citation tags are left out of the title");
  assert.equal(B.catalog(data).find(i => i.type === "event").key, fact.key, "the key stays the same");
  assert.ok(items.some(i => i.type === "exhibit" && i.label === "Exhibit 1"));
});

test("an element's status follows what is connected to it", () => {
  const data = sample();
  const count = data.counts[0];
  assert.deepEqual(B.suggestedElements(count), ["We owned or possessed the property", "They entered or interfered without permission", "Damages from the entry"]);
  const { element, card: el } = B.addElement(data, count.id, "They destroyed the house");
  assert.equal(B.elementStatus(data, element.id).status, "none");

  const admitted = B.addCard(data, "event", B.uidOf(data.timeline[0], "ev"));   // status Admitted
  const denied = B.addCard(data, "event", B.uidOf(data.timeline[2], "ev"));     // status Denied
  const exhibit = B.addCard(data, "exhibit", B.uidOf(require("../modules/case-documents").exhibits(data)[1], "ex"));

  B.connect(data, exhibit.id, el.id, "proves");
  assert.equal(B.elementStatus(data, element.id).status, "supported");
  B.connect(data, denied.id, el.id, "proves");
  assert.equal(B.elementStatus(data, element.id).status, "disputed");
  B.connect(data, admitted.id, el.id, "proves");
  assert.equal(B.elementStatus(data, element.id).status, "admitted");

  // A proposed link doesn't count until accepted
  const data2 = sample();
  const e2 = B.addElement(data2, data2.counts[0].id, "X");
  const f = B.addCard(data2, "event", B.uidOf(data2.timeline[0], "ev"));
  const link = B.connect(data2, f.id, e2.card.id, "proves", { proposed: true });
  assert.equal(B.elementStatus(data2, e2.element.id).status, "none");
  B.acceptLink(data2, link.id);
  assert.equal(B.elementStatus(data2, e2.element.id).status, "admitted");
});

test("the proof chart groups proof by kind and counts the gaps", () => {
  const data = sample();
  const a = B.addElement(data, data.counts[0].id, "Owned the house");
  B.addElement(data, data.counts[0].id, "Value of the loss");
  const ex = B.addCard(data, "exhibit", B.uidOf(require("../modules/case-documents").exhibits(data)[0], "ex"));
  const fact = B.addCard(data, "event", B.uidOf(data.timeline[0], "ev"));
  B.connect(data, ex.id, a.card.id, "proves");
  B.connect(data, fact.id, a.card.id, "supports");
  const chart = B.proofChart(data);
  const first = chart[0];
  assert.equal(first.label, "Count 1");
  assert.equal(first.elements[0].status, "admitted");
  assert.equal(first.elements[0].admissions.length, 1);
  assert.equal(first.elements[0].exhibits.length, 1);
  assert.equal(first.elements[1].status, "none");
  assert.equal(first.gaps, 1);
  assert.match(B.gapAdvice(first.elements[1]), /request for admission/);
});

test("references, removal and pruning", () => {
  const data = sample();
  const el = B.addElement(data, data.counts[1].id, "An element");
  assert.deepEqual(B.resolveRef(data, "Count 2 element 1"), { type: "element", key: el.element.id });
  assert.equal(B.resolveRef(data, "count 1").type, "count");
  assert.equal(B.resolveRef(data, "Fact 3").type, "event");
  assert.equal(B.resolveRef(data, "Exhibit 2").type, "exhibit");
  assert.equal(B.resolveRef(data, "3").type, "exhibit");
  assert.equal(B.resolveRef(data, "Count 9"), null);

  const fact = B.addCard(data, "event", B.uidOf(data.timeline[0], "ev"));
  B.connect(data, fact.id, el.card.id, "proves");
  data.timeline.splice(0, 1);  // the fact is deleted from the case
  assert.equal(B.prune(data), 1);
  assert.equal(data.board.links.some(l => l.from === fact.id), false);
  B.removeCard(data, el.card.id);
  assert.equal(data.board.elements.length, 0, "an element goes with its card");
});

test("layouts put claims in columns, or facts by date", () => {
  const data = sample();
  const el = B.addElement(data, data.counts[0].id, "E");
  const ex = B.addCard(data, "exhibit", B.uidOf(require("../modules/case-documents").exhibits(data)[0], "ex"));
  B.connect(data, ex.id, el.card.id, "proves");
  B.addCard(data, "event", B.uidOf(data.timeline[1], "ev"));
  B.addCard(data, "event", B.uidOf(data.timeline[0], "ev"));
  B.autoLayout(data, "claims");
  const countCard = data.board.cards.find(c => c.type === "count");
  assert.equal(el.card.x, countCard.x);
  assert.ok(el.card.y > countCard.y);
  assert.equal(ex.y, el.card.y, "the proof sits beside its element");
  B.autoLayout(data, "timeline");
  const evs = data.board.cards.filter(c => c.type === "event");
  const first = evs.find(c => c.key === data.timeline[0].uid);
  const second = evs.find(c => c.key === data.timeline[1].uid);
  assert.ok(first.x <= second.x, "earlier facts to the left");
  const s = B.summary(data);
  assert.equal(s.claims[0].elements[0].ref, "Count 1 element 1");
});

test("the agent links by reference: confirmed links count, suggestions wait, and the view lists items", () => {
  const data = sample();
  B.catalog(data);
  const countKey = data.counts[0].id;
  B.addElement(data, countKey, "They entered without permission");
  const el = B.catalog(data).find(i => i.type === "element").label;            // "Count 1 element 1"
  assert.equal(el, "Count 1 element 1");
  const fact = B.catalog(data).find(i => i.type === "event").label;

  assert.equal(B.linkRefs(data, { from: fact, to: el, type: "proves", note: "x" }).status, "added");      // a suggestion
  assert.equal(B.boardOf(data).links.find(l => l.type === "proves").proposed, true);
  assert.equal(B.linkRefs(data, { from: fact, to: el, type: "proves" }, { confirmed: true }).status, "accepted");
  assert.equal(B.linkRefs(data, { from: fact, to: el, type: "proves" }, { confirmed: true }).status, "unchanged");
  assert.equal(B.linkRefs(data, { from: "Fact 999", to: el, type: "proves" }).status, "error");
  assert.ok(B.linkBetween(data, el, fact));                                     // either direction

  const view = B.agentView(data);
  assert.deepEqual(view.links.map(l => [l.from, l.type, l.to, Boolean(l.suggestion)]), [[fact, "proves", el, false]]);
  assert.ok(view.items.some(i => i.ref === fact && i.onBoard));
  assert.ok(view.items.some(i => !i.onBoard));
});
