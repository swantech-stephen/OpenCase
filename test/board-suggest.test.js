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

test("refs and raw text for notes, elements and facts; unknown cards give nothing", () => {
  const d = jack();
  const note = B.addNote(d, "Call the neighbor about #[Exhibit 2]");
  const noteCard = B.boardOf(d).cards.find(c => c.type === "note");
  assert.ok(note && noteCard);
  assert.equal(S.refOf(d, noteCard), "Note 1");
  assert.match(S.rawText(d, noteCard), /#\[Exhibit 2\]/);
  assert.deepEqual(S.tagsIn("see #[Exhibit 2] and #[ Exhibit 3, Pg 1 ] and #[]"), ["Exhibit 2", "Exhibit 3, Pg 1"]);
  assert.equal(S.refOf(d, { type: "event", key: "nope" }), "");
  assert.equal(S.rawText(d, { type: "event", key: "nope" }), "");
  assert.equal(S.rawText(d, { type: "mystery", key: "x" }), "");
  assert.equal(S.tagTarget(d, "Exhibit 999"), null);
  assert.deepEqual(S.tagTarget(d, "Exhibit 2, Pg 1"), { ref: Docs.exhibits(d)[1].id || "Exhibit 2", pages: [1] });
  assert.deepEqual(S.connectTags(d, "no-such-card"), []);
});

test("a note's tag connects it to the exhibit it names", () => {
  const d = jack();
  exCard(d, 1);
  B.addNote(d, "Ask about #[Exhibit 2]");
  const noteCard = B.boardOf(d).cards.find(c => c.type === "note");
  const made = S.connectTags(d, noteCard.id);
  assert.equal(made.length, 1);
  assert.match(made[0].to, /^Note/);
  assert.ok(B.boardOf(d).links.some(l => l.to === noteCard.id && !l.proposed), "an accepted link to the note");
});

test("accept: no answers means every card is missing; 'from' points out of the card; names match loosely", () => {
  const d = jack();
  const f5 = factCard(d, 4);
  exCard(d, 0); exCard(d, 1);
  const c = S.candidates(d, f5.id);
  const none = S.accept(d, f5.id, c, null);
  assert.equal(none.missing.length, c.length);
  assert.equal(none.added.length, 0);
  const r = S.accept(d, f5.id, c, [
    { card: "  exhibit 1. ", connect: true, direction: "from", type: "related", pages: "", reason: "same day" },
    { card: "Exhibit 2", connect: true, direction: "sideways", type: "supports", pages: "", reason: "x".repeat(500) }
  ]);
  assert.deepEqual(r.added.map(a => [a.ref, a.outgoing]), [["Exhibit 1", true], ["Exhibit 2", true]]);
  const long = B.boardOf(d).links.find(l => l.note && l.note.startsWith("xxx"));
  assert.ok(long.note.length <= 300, "a long reason is clipped");
});

test("the prompt lists every candidate in order and asks for one answer each", () => {
  const d = jack();
  const f5 = factCard(d, 4);
  for (let i = 0; i < 3; i++) exCard(d, i);
  const c = S.candidates(d, f5.id);
  const m = S.messages(d, f5.id, c);
  assert.match(m[0].content, /EACH listed card/);
  const order = c.map(x => m[1].content.indexOf(`- ${x.ref} [`));
  assert.ok(order.every(i => i > 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.match(m[1].content, new RegExp(`Decide for each of these ${c.length} cards`));
});

test("accept: a small model's loose answers are read as meant", () => {
  const d = jack();
  const f5 = factCard(d, 4);
  exCard(d, 0); exCard(d, 1); exCard(d, 2);
  const c = S.candidates(d, f5.id);
  assert.deepEqual(c.map(x => x.ref), ["Exhibit 1", "Exhibit 2", "Exhibit 3"]);
  const r = S.accept(d, f5.id, c, [
    { card: "#[Exhibit 1]", connect: "false", direction: "from", type: "supports", pages: "", reason: "Unrelated" },
    { card: "Exhibit B", connect: "yes", direction: "To", type: "Contradiction", pages: "", reason: "Cuts against it" },   // answered in place of Exhibit 2
    { card: "Exhibit 3", connect: true, direction: "TO", type: "Supports", pages: "", reason: "Backs it" }
  ]);
  assert.deepEqual(r.declined, ["Exhibit 1"], '"connect": "false" is a no');
  assert.deepEqual(r.added.map(a => [a.ref, a.type, a.outgoing]).sort(), [["Exhibit 2", "contradicts", false], ["Exhibit 3", "supports", false]]);
  assert.deepEqual(r.missing, []);
});
