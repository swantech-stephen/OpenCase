// Contradiction finder (issue #214): statements, batches, and only findings that cite and quote the case
const test = require("node:test");
const assert = require("node:assert");
const Contradictions = require("../modules/contradictions");
const CaseBoard = require("../modules/case-board");

function planted() {
  return {
    partyRole: "plaintiff",
    timeline: [{ date: "2026-03-03", event: "Defendant received the repair invoice.", status: "Denied" }],
    interrogatories: [{ id: "int1", number: 4, servedBy: "plaintiff", text: "State when you first received the repair invoice.", response: "Defendant never received any invoice from Plaintiff." }],
    admissions: [{ id: "rfa1", number: 2, servedBy: "plaintiff", text: "Admit you received the invoice.", status: "Denied", response: "" }],
    documents: [{ id: "Exhibit 1", category: "evidence", pages: [{ rawText: "From: Dan Jones\nThanks, I got your invoice on March 3 and I'm reviewing it." }] }],
    people: [{ id: "p1", name: "Dan Jones", role: "Party" }]
  };
}

test("their answers and denials are their statements; exhibit pages are evidence", () => {
  const list = Contradictions.statements(planted());
  const cites = list.map(s => `${s.side}:${s.cite}`);
  assert.ok(cites.includes("theirs:Our Interrogatory 4"));
  assert.ok(cites.includes("theirs:Our RFA 2"));
  assert.ok(cites.includes("theirs:Fact 1"));
  assert.ok(cites.includes("evidence:Exhibit 1, Pg 1"));
  const [batch] = Contradictions.batches(planted());
  assert.strictEqual(batch.evidence.length, 1);
  assert.match(Contradictions.messages(planted(), batch)[1].content, /\[Our Interrogatory 4\] \(their answer\)/);
});

test("keeps findings that quote the case word for word, drops invented ones and repeats", () => {
  const c = planted();
  const reply = { findings: [
    { a: { cite: "Our Interrogatory 4", quote: "never received any invoice" }, b: { cite: "Exhibit 1, Pg 1", quote: "I got your invoice on March 3" }, why: "He says he never got it; his email says he did.", witness: "Dan Jones" },
    { a: { cite: "Our Interrogatory 4", quote: "paid in full" }, b: { cite: "Exhibit 1, Pg 1", quote: "reviewing it" }, why: "invented" },
    { a: { cite: "Our Interrogatory 9", quote: "x" }, b: { cite: "Exhibit 1, Pg 1", quote: "reviewing it" }, why: "no such" }
  ] };
  const out = Contradictions.accept(c, reply);
  assert.strictEqual(out.added.length, 1);
  assert.strictEqual(out.dropped.length, 2);
  assert.strictEqual(c.contradictions[0].a.cite, "Our Interrogatory 4");
  // The same pair again, either way round, isn't added twice
  const again = Contradictions.accept(c, { findings: [{ a: reply.findings[0].b, b: reply.findings[0].a, why: "x" }] });
  assert.strictEqual(again.added.length, 0);
});

test("a finding goes on the board as a contradicts link, and into a deposition outline", () => {
  const c = planted();
  const [f] = Contradictions.accept(c, { findings: [
    { a: { cite: "Our RFA 2", quote: "Denied" }, b: { cite: "Exhibit 1, Pg 1", quote: "I got your invoice" }, why: "Denied receipt, but his email confirms it." }
  ] }).added;
  const out = Contradictions.toBoard(c, f);
  assert.ok(out.link);
  assert.strictEqual(out.link.type, "contradicts");
  assert.deepStrictEqual(out.link.pages, [1]);
  assert.strictEqual(CaseBoard.boardOf(c).notes.length, 1);   // the RFA isn't a board item, so it's a note
  f.outlinePerson = "p1";
  const [topic] = Contradictions.outlineTopics(c, c.people[0]);
  assert.match(topic.questions[0], /You said “Denied” \(Our RFA 2\)/);
  assert.match(topic.questions[1], /Exhibit 1, Pg 1 says “I got your invoice”/);
});

test("batches: evidence is split to fit the budget, every batch carries all of their statements; none of theirs, no batches", () => {
  const c = planted();
  c.documents[0].pages = Array.from({ length: 5 }, (_, i) => ({ rawText: `Page ${i + 1}. ` + "The roof leaked. ".repeat(150) }));
  const list = Contradictions.statements(c);
  const b = Contradictions.batches(c, { budget: 6000, list });
  assert.ok(b.length >= 2, `split into ${b.length}`);
  const theirCount = list.filter(s => s.side === "theirs").length;
  assert.ok(b.every(x => x.theirs.length === theirCount));
  assert.strictEqual(b.reduce((n, x) => n + x.evidence.length, 0), list.filter(s => s.side === "evidence").length, "every page is in exactly one batch");
  assert.deepStrictEqual(Contradictions.batches({ partyRole: "plaintiff" }), []);
  const onlyTheirs = Contradictions.batches(c, { list: list.filter(s => s.side === "theirs") });
  assert.strictEqual(onlyTheirs.length, 1);
  assert.match(Contradictions.messages(c, onlyTheirs[0])[1].content, /compare their statements with each other/);
});

test("quotes match ignoring case, curly quotes and punctuation, but must be at least a few letters", () => {
  const s = { text: "Defendant didn’t receive ANY invoice, ever." };
  assert.ok(Contradictions.quoted(s, "didn't receive any invoice"));
  assert.ok(!Contradictions.quoted(s, "received the invoice"));
  assert.ok(!Contradictions.quoted(s, "an"));
});

test("accept: a bare array works; a finding citing the same statement twice is dropped; dismissed ones aren't open", () => {
  const c = planted();
  const r = Contradictions.accept(c, [
    { a: { cite: "Our RFA 2", quote: "received the invoice" }, b: { cite: "our rfa 2", quote: "received the invoice" }, why: "x" },
    { a: { cite: "Our Interrogatory 4", quote: "never received any invoice" }, b: { cite: "Exhibit 1, Pg 1", quote: "I got your invoice on March 3" }, why: "He got it." }
  ]);
  assert.strictEqual(r.added.length, 1);
  assert.match(r.dropped[0], /Same statement twice/);
  assert.strictEqual(Contradictions.accept(c, { nonsense: true }).added.length, 0);
  assert.strictEqual(Contradictions.open(c).length, 1);
  c.contradictions[0].status = "dismissed";
  assert.strictEqual(Contradictions.open(c).length, 0);
  assert.deepStrictEqual(Contradictions.open({}), []);
});

test("outline topics are only the open findings assigned to that person", () => {
  const c = planted();
  Contradictions.accept(c, [{ a: { cite: "Our Interrogatory 4", quote: "never received any invoice" }, b: { cite: "Exhibit 1, Pg 1", quote: "I got your invoice" }, why: "" }]);
  const f = c.contradictions[0];
  assert.match(Contradictions.outlineTopic(f).topic, /Our Interrogatory 4 and Exhibit 1, Pg 1 conflict/);
  assert.strictEqual(Contradictions.outlineTopics(c, { id: "p1" }).length, 0);
  f.outlinePerson = "p1";
  assert.strictEqual(Contradictions.outlineTopics(c, { id: "p1" }).length, 1);
  assert.strictEqual(Contradictions.outlineTopics(c, null).length, 0);
});
