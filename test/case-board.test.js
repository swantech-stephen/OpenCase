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

test("links cite exhibit pages: from the reference or given, checked, merged and shown in the proof chart", () => {
  const c = {
    partyRole: "PLAINTIFF",
    counts: [{ id: "c1", title: "Breach of contract" }],
    documents: [{ id: "Exhibit 1", tags: ["evidence"], description: "The invoices", pages: [{}, {}, {}, {}] }],
    interrogatories: [{ id: "i1", text: "Do you admit you were paid?", servedBy: "PLAINTIFF", response: "Yes, on May 1." }]
  };
  B.addElement(c, "c1", "We performed");
  assert.deepEqual(B.parsePages("Pg 2, 4, 6–7"), [2, 4, 6, 7]);
  assert.equal(B.pagesText([1, 2, 3, 5]), "Pg 1–3, 5");

  const first = B.linkRefs(c, { from: "Exhibit 1, Pg 2-3", to: "Count 1 element 1", type: "proves" }, { confirmed: true });
  assert.deepEqual([first.status, first.from], ["added", "Exhibit 1, Pg 2–3"]);
  assert.equal(B.linkRefs(c, { from: "Exhibit 1", to: "Count 1 element 1", type: "proves", pages: [9] }, { confirmed: true }).error, "Exhibit 1 has 4 pages; there is no page 9.");
  assert.equal(B.linkRefs(c, { from: "Ex. 1 p. 4", to: "Count 1 element 1", type: "proves" }, { confirmed: true }).status, "pages added");
  assert.equal(B.linkRefs(c, { from: "Count 1", to: "Count 1 element 1", type: "related", pages: [1] }).error, "Pages are for an exhibit: one end of the link must be an exhibit.");
  B.linkRefs(c, { from: "Our Interrogatory 1", to: "Count 1 element 1", type: "proves" }, { confirmed: true });

  const el = B.proofChart(c)[0].elements[0];
  assert.deepEqual(el.exhibits, ["Exhibit 1, Pg 2–4: The invoices"]);
  assert.deepEqual(el.discovery, ["Our Interrogatory 1: Do you admit you were paid? Answer: Yes, on May 1."]);
  const view = B.agentView(c);
  assert.equal(view.links.find(l => l.from === "Exhibit 1").pages, "Pg 2–4");
  assert.deepEqual(view.items.find(i => i.ref === "Our Interrogatory 1").response, "Yes, on May 1.");
  assert.equal(view.items.find(i => i.ref === "Exhibit 1").pages, 4);
});

test("the agent's item list shares its room between kinds, so discovery isn't crowded out", () => {
  const c = { partyRole: "PLAINTIFF", timeline: Array.from({ length: 400 }, (_, i) => ({ event: `Fact ${i}` })), interrogatories: [{ text: "Q1", servedBy: "DEFENDANT" }, { text: "Q2", servedBy: "DEFENDANT" }] };
  const view = B.agentView(c);
  assert.ok(view.items.some(i => i.ref === "Their Interrogatory 2"));
  assert.equal(view.items.length, 240);
  assert.equal(view.moreItems, 162);
});

test("an expanded card shows the item's full text and every connection, and expanding is saved on the card", () => {
  const CaseBoard = require("../modules/case-board");
  const long = "The parties signed the lease on January 2. " + "It ran for twelve months at $1,500 a month. ".repeat(6);
  const data = {
    partyRole: "PLAINTIFF",
    counts: [{ id: "c1", title: "Breach of contract", description: "They failed to pay rent." }],
    timeline: [{ date: "2026-01-02", event: long, status: "Admitted", response: "Admitted." }],
    documents: []
  };
  const count = CaseBoard.addCard(data, "count", "c1");
  const el = CaseBoard.addElement(data, "c1", "A valid contract existed");
  const elCard = CaseBoard.boardOf(data).cards.find(c => c.type === "element");
  const fact = CaseBoard.addCard(data, "event", CaseBoard.uidOf(data.timeline[0], "ev"));
  CaseBoard.connect(data, fact.id, elCard.id, "proves", { note: "The signed lease" });

  const factMore = CaseBoard.expandedDetail(data, fact);
  assert.deepEqual(factMore.sections.map(s => s.label), ["Date", "Fact", "Their response"]);
  assert.equal(factMore.sections[1].text, long.trim());   // not clipped
  assert.equal(factMore.sections[2].text, "Admitted: Admitted.");
  assert.equal(factMore.connections.length, 1);
  assert.equal(factMore.connections[0].label, "proves");
  assert.equal(factMore.connections[0].outgoing, true);
  assert.equal(factMore.connections[0].otherId, elCard.id);
  assert.equal(factMore.connections[0].note, "The signed lease");

  const countMore = CaseBoard.expandedDetail(data, count);
  assert.ok(countMore.sections.some(s => s.label === "Element 1 (Admitted)" && s.text === "A valid contract existed"));
  assert.ok(el);

  assert.equal(CaseBoard.setExpanded(data, fact.id, true), 1);
  assert.equal(fact.expanded, true);
  assert.equal(CaseBoard.setExpanded(data, null, true), 2);   // the rest
  assert.equal(CaseBoard.setExpanded(data, null, false), 3);
  assert.equal("expanded" in fact, false);
});

test("focus depth, search and saved views (issue #172)", () => {
  const data = sample();
  const count = data.counts[0];
  const { card: el } = B.addElement(data, count.id, "They flattened the zebrawood gazebo");
  const countCard = B.boardOf(data).cards.find(c => c.type === "count" && c.key === count.id);
  const fact = B.addCard(data, "event", B.uidOf(data.timeline[0], "ev"));
  const exhibit = B.addCard(data, "exhibit", B.catalog(data).find(i => i.type === "exhibit").key);
  B.connect(data, fact.id, el.id, "proves");
  B.connect(data, exhibit.id, fact.id, "supports");

  const one = B.neighborhood(data, el.id, 1);
  const direct = new Set([el.id]);
  B.boardOf(data).links.forEach(l => { if (l.from === el.id) direct.add(l.to); if (l.to === el.id) direct.add(l.from); });
  assert.deepEqual([...one].sort(), [...direct].sort(), "one step: the card and what it's linked to");
  assert.ok(one.has(fact.id) && one.has(countCard.id));
  assert.ok(!one.has(exhibit.id));
  assert.ok(B.neighborhood(data, el.id, 2).has(exhibit.id), "two steps reaches the exhibit behind the fact");

  assert.deepEqual(B.searchCards(data, "ZEBRAWOOD flattened").sort(), [countCard.id, el.id].sort(), "every word, any order, any case: the element and the claim that lists it");
  assert.ok(B.searchCards(data, "straw house").length > 1, "full text counts too");
  assert.deepEqual(B.searchCards(data, "  "), []);

  data.board.view = { x: -100, y: 20, zoom: 0.5 };
  const v = B.saveView(data, "Count I proof", { hidden: ["note", "bogus"], focus: el.id, depth: 2, query: "straw" });
  assert.deepEqual(v.hidden, ["note"]);
  assert.equal(B.saveView(data, "count i PROOF", { focus: null }).id, v.id, "same name replaces the view");
  assert.equal(B.boardOf(data).views.length, 1);
  B.saveView(data, "Opening", { focus: el.id, depth: 2, query: "straw" });
  data.board.view = { x: 0, y: 0, zoom: 1 };
  B.removeCard(data, el.id);
  const opening = B.boardOf(data).views.find(x => x.name === "Opening");
  assert.deepEqual(B.applyView(data, opening.id), { hidden: [], focus: null, depth: 2, query: "straw" }, "a focus card that left the board is dropped");
  assert.deepEqual(data.board.view, { x: -100, y: 20, zoom: 0.5 });
  assert.ok(B.removeView(data, opening.id));
  assert.equal(B.applyView(data, opening.id), null);
});
