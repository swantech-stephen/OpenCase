// Case board arrangements: nothing overlaps, and the lines cross as little as the arrangement allows
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../modules/case-board");
const L = require("../modules/case-board-layout");
const { DEMO_CASES } = require("../modules/demo-cases");

// The demo case with every claim's usual elements and a web of links, some deliberately crosswise
function busyBoard() {
  const data = JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));
  B.catalog(data);
  data.counts.forEach(c => B.suggestedElements(c).forEach(t => B.addElement(data, c.id, t)));
  const items = B.catalog(data);
  const facts = items.filter(i => i.type === "event").map(i => i.label);
  const exhibits = items.filter(i => i.type === "exhibit").map(i => i.label);
  const elements = items.filter(i => i.type === "element").map(i => i.label);
  facts.forEach((f, i) => B.linkRefs(data, { from: f, to: elements[(i * 5) % elements.length], type: "proves" }, { confirmed: true }));
  exhibits.forEach((x, i) => {
    B.linkRefs(data, { from: x, to: facts[(i * 3 + 1) % facts.length], type: "supports" }, { confirmed: true });
    B.linkRefs(data, { from: x, to: elements[elements.length - 1 - (i % elements.length)], type: "proves" }, { confirmed: true });
  });
  B.addNote(data, "A loose note with nothing linked");
  return data;
}

test("every arrangement places every card without overlaps", () => {
  for (const id of L.IDS) {
    const data = busyBoard();
    const out = B.autoLayout(data, id);
    const board = B.boardOf(data);
    assert.deepEqual(L.overlaps(board), [], id);
    assert.ok(board.cards.every(c => Number.isFinite(c.x) && Number.isFinite(c.y) && c.x >= 0 && c.y >= 0), id);
    assert.ok(Number.isInteger(out.crossings), id);
  }
});

test("untangling lowers crossings, and Fewest crossings picks the cleanest arrangement", () => {
  const scores = {};
  for (const id of ["claims", "flow", "mindmap", "spread", "best"]) {
    const data = busyBoard();
    scores[id] = B.autoLayout(data, id);
    // What the score says matches the board as placed
    assert.equal(L.measure(B.boardOf(data)).crossings, scores[id].crossings, id);
  }
  const others = ["claims", "flow", "mindmap", "spread"].map(id => scores[id].crossings * 100 + scores[id].throughCards * 70);
  assert.ok(scores.best.crossings * 100 + scores.best.throughCards * 70 <= Math.min(...others) + 1);
  assert.ok(["claims", "flow", "mindmap", "spread"].includes(scores.best.layout));
});

test("a simple crosswise pattern comes out with no crossings", () => {
  // Two elements, each proven by its own fact, but the facts listed in the opposite order
  const data = { counts: [{ id: "c1", title: "Breach of contract" }], timeline: [
    { date: "2026-01-01", event: "B fact", uid: "ev_b" }, { date: "2026-01-02", event: "A fact", uid: "ev_a" }] };
  const a = B.addElement(data, "c1", "Element A").card;
  const b = B.addElement(data, "c1", "Element B").card;
  B.linkRefs(data, { from: "Fact 2", to: "Count 1 element 1", type: "proves" }, { confirmed: true });
  B.linkRefs(data, { from: "Fact 1", to: "Count 1 element 2", type: "proves" }, { confirmed: true });
  for (const id of ["flow", "claims", "best"]) assert.equal(B.autoLayout(data, id).crossings, 0, id);
  assert.ok(a && b);
});
