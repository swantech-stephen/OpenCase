const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../modules/case-board");
const S = require("../modules/board-suggest");
const Docs = require("../modules/case-documents");
const { DEMO_CASES } = require("../modules/demo-cases");

const jack = () => { const d = JSON.parse(JSON.stringify(DEMO_CASES.jack.data)); Docs.migrate(d); d.board = null; return d; };
const exCard = (d, i) => B.addCard(d, "exhibit", B.uidOf(Docs.exhibits(d)[i], "ex"));
const factCard = (d, i) => B.addCard(d, "event", B.uidOf(d.timeline[i], "ev"));

test("tags connect a fact to the exhibit it cites, and an exhibit to the facts citing it", () => {
  const d = jack();
  const f5 = factCard(d, 4), f6 = factCard(d, 5), f4 = factCard(d, 3);
  const ex4 = exCard(d, 3);
  const fromFact = S.connectTags(d, f5.id);
  assert.deepEqual(fromFact.map(r => `${r.from} -${r.type}-> ${r.to.replace(/ \(.*\)/, "")} ${r.status}`), ["Exhibit 4, Pg 1 -supports-> Fact 5 added"]);
  const fromExhibit = S.connectTags(d, ex4.id);
  assert.deepEqual(fromExhibit.map(r => `${r.from} -> ${r.to.replace(/ \(.*\)/, "")} ${r.status}`), ["Exhibit 4, Pg 1 -> Fact 5 unchanged", "Exhibit 4, Pg 1 -> Fact 6 added"]);
  const links = B.boardOf(d).links;
  assert.equal(links.length, 2);
  assert.ok(links.every(l => !l.proposed && l.pages[0] === 1), "accepted, citing page 1");
  assert.equal(S.connectTags(d, f4.id).length, 0, "an untagged fact gets nothing");
  assert.ok(f6);
});

test("candidates skip linked cards; batches; accept requires an answer for each", () => {
  const d = jack();
  const f5 = factCard(d, 4);
  for (let i = 0; i < 4; i++) exCard(d, i);
  factCard(d, 3);
  S.connectTags(d, f5.id);
  const c = S.candidates(d, f5.id);
  assert.deepEqual(c.map(x => x.ref), ["Exhibit 1", "Exhibit 2", "Exhibit 3", "Fact 4"]);
  assert.deepEqual(S.batches([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  const msgs = S.messages(d, f5.id, c);
  assert.match(msgs[1].content, /The card: Fact 5 \[event\]/);
  assert.match(msgs[1].content, /- Fact 4 \[event\]/);
  const r = S.accept(d, f5.id, c, [
    { card: "Fact 4", connect: true, direction: "to", type: "supports", pages: "", reason: "He entered before leaving with the goose" },
    { card: "exhibit 2", connect: false, direction: "from", type: "related", pages: "", reason: "Unrelated" },
    { card: "Exhibit 3", connect: true, direction: "to", type: "contradicts", pages: "9", reason: "Inventory says the goose was theirs" }
  ]);
  assert.deepEqual(r.added.map(a => `${a.ref} ${a.type} ${a.outgoing}`), ["Exhibit 3 contradicts false", "Fact 4 supports false"]);
  assert.deepEqual(r.declined, ["Exhibit 2"]);
  assert.deepEqual(r.missing.map(m => m.ref), ["Exhibit 1"]);
  const sugg = B.boardOf(d).links.filter(l => l.proposed);
  assert.equal(sugg.length, 2, "AI answers are suggestions");
  assert.ok(sugg.some(l => l.note === "Inventory says the goose was theirs" && !l.pages), "a bad page is dropped, the suggestion kept");
});
