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
