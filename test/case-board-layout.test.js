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

// A small board as plain data (what the Web Worker receives)
function plain() {
  const cards = [
    { id: "f2", type: "event" }, { id: "f1", type: "event" }, { id: "x1", type: "exhibit" },
    { id: "c1", type: "count" }, { id: "e1", type: "element" }, { id: "n1", type: "note" }, { id: "p1", type: "person" }
  ];
  const links = [{ from: "f1", to: "x1" }, { from: "f2", to: "e1" }, { from: "e1", to: "c1" }, { from: "x1", to: "nope" }, { from: "f1", to: "f1" }];
  return { board: { cards, links }, ranks: { f1: 1, f2: 2, e1: 1, c1: 1, x1: 1 }, countOf: { e1: "c1" }, countKeys: ["c1"] };
}

test("arrangeData works on plain data, leaves the input alone, and reports progress up to 1", () => {
  const input = plain();
  const seen = [];
  const out = L.arrangeData(input, "best", f => seen.push(f));
  assert.equal(Object.keys(out.positions).length, 7);
  assert.ok(input.board.cards.every(c => c.x == null), "the input cards aren't moved");
  assert.equal(seen.at(-1), 1);
  assert.ok(seen.every((f, i) => f >= 0 && f <= 1 && (i === 0 || f >= seen[i - 1] - 1e-9)), "progress only goes up");
  // Links to missing cards and to themselves are ignored rather than breaking anything
  assert.ok(Number.isInteger(out.crossings));
});

test("an unknown arrangement falls back to By claim; an empty board is fine", () => {
  assert.equal(L.arrangeData(plain(), "sideways").layout, "claims");
  const empty = L.arrange({ cards: [], links: [] }, "flow");
  assert.equal(empty.crossings, 0);
});

test("Timeline puts facts left to right by date, with what each connects to beneath it", () => {
  const out = L.arrangeData(plain(), "timeline").positions;
  assert.ok(out.f1.x < out.f2.x, "Fact dated first is on the left");
  assert.equal(out.f1.y, out.f2.y);
  assert.equal(out.x1.x, out.f1.x, "the exhibit sits under the fact it backs up");
  assert.ok(out.x1.y > out.f1.y);
});

test("By kind gives each kind its own column, in the usual order", () => {
  const out = L.arrangeData(plain(), "kind").positions;
  const col = id => out[id].x;
  assert.ok(col("c1") < col("e1") && col("e1") < col("f1") && col("f1") < col("x1") && col("x1") < col("p1") && col("p1") < col("n1"));
  assert.equal(col("f1"), col("f2"));
  assert.ok(out.f1.y < out.f2.y, "within a column, by date");
});

test("measured card sizes are respected: tall cards don't overlap", () => {
  const input = plain();
  input.sizes = Object.fromEntries(input.board.cards.map(c => [c.id, { w: 300, h: 400 }]));
  for (const id of L.IDS) {
    const out = L.arrangeData(input, id);
    const board = { cards: input.board.cards.map(c => ({ ...c, ...out.positions[c.id] })), links: [] };
    assert.deepEqual(L.overlaps(board, input.sizes), [], id);
  }
});

test("measure counts a crossing for an X, and none once it's uncrossed", () => {
  const cards = [{ id: "a", type: "event", x: 0, y: 0 }, { id: "b", type: "event", x: 0, y: 300 }, { id: "c", type: "element", x: 600, y: 0 }, { id: "d", type: "element", x: 600, y: 300 }];
  const crossed = { cards, links: [{ from: "a", to: "d" }, { from: "b", to: "c" }] };
  assert.equal(L.measure(crossed).crossings, 1);
  const straight = { cards, links: [{ from: "a", to: "c" }, { from: "b", to: "d" }] };
  assert.equal(L.measure(straight).crossings, 0);
});
