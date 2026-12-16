const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/depo-practice");

const caseData = () => ({
  partyRole: "plaintiff", caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Ray" },
  people: [{ id: "p1", name: "Ann Lee", role: "Party" }],
  timeline: [{ date: "2025-03-01", event: "Ann Lee paid Bob Ray $500 by check." }],
  exhibits: [{ id: "Exhibit 1", pages: [{ rawText: "Receipt: Ann Lee paid $500 on March 1." }] }]
});

test("the record cites the facts and exhibits about the person", () => {
  const cd = caseData();
  const r = D.record(cd, cd.people[0]);
  assert.match(r, /Fact 1 \(2025-03-01\)/);
  assert.match(r, /#\[Exhibit 1, Pg 1\]/);
});

test("questions come from the other side and follow objections", () => {
  const cd = caseData();
  const s = D.start(cd, cd.people[0], "theirs");
  assert.equal(cd.depoPractice.length, 1);
  let m = D.questionMessages(cd, s);
  assert.match(m[0].content, /counsel for the defendant \(Bob Ray\)/);
  D.addQuestion(s, { question: "How much did you pay?", topic: "payment", done: false });
  D.answer(s, "Around $500 I think", "form");
  m = D.questionMessages(cd, s);
  assert.match(m[0].content, /form objection/);
  assert.match(m[1].content, /Q: How much did you pay\?/);
  D.addQuestion(s, { question: "What did your lawyer tell you?", topic: "x", done: false });
  D.answer(s, "secret", "privilege");
  assert.equal(s.turns[1].a, "");
});

test("the review keeps only valid findings", () => {
  const cd = caseData();
  const s = D.start(cd, cd.people[0]);
  D.addQuestion(s, { question: "When?", topic: "", done: false });
  D.answer(s, "April");
  const r = D.storeReview(s, { summary: "One conflict.", findings: [
    { turn: 1, kind: "conflict", note: "The receipt says March 1.", earlier: "paid $500 on March 1", cite: "#[Exhibit 1, Pg 1]" },
    { turn: 9, kind: "ok", note: "", earlier: "", cite: "" },
    { turn: 1, kind: "made-up", note: "", earlier: "", cite: "" }
  ] });
  assert.equal(r.findings.length, 1);
  assert.equal(r.findings[0].kind, "conflict");
});

test("preparing your own witness: the asker is your own counsel", () => {
  const cd = caseData();
  const s = D.start(cd, cd.people[0], "ours");
  const m = D.questionMessages(cd, s);
  assert.match(m[0].content, /counsel for the plaintiff \(Ann Lee\), preparing their own witness/);
  assert.match(m[0].content, /what the other side is likely to ask/);
  assert.match(m[1].content, /none yet: start with the usual preliminaries/);
  // A defendant's practice is asked by the plaintiff's side
  const def = { ...caseData(), partyRole: "defendant" };
  assert.match(D.questionMessages(def, D.start(def, def.people[0])).at(0).content, /counsel for the plaintiff \(Ann Lee\), the other side/);
});

test("a privilege instruction moves the questioning on and shows in the transcript", () => {
  const cd = caseData();
  const s = D.start(cd, cd.people[0]);
  D.addQuestion(s, { question: "What did your lawyer say?", topic: "advice" });
  D.answer(s, "She said...", "privilege");
  assert.match(D.questionMessages(cd, s)[0].content, /instructed not to answer/);
  assert.match(D.transcriptText(s), /\[Instruct not to answer \(privilege\)\] A: \(no answer\)/);
});

test("empty questions are ignored, odd objections are dropped, and you can't answer before a question", () => {
  const cd = caseData();
  const s = D.start(cd, cd.people[0]);
  assert.throws(() => D.answer(s, "hi"), /no question/);
  assert.equal(D.addQuestion(s, { question: "   " }), null);
  assert.equal(D.addQuestion(s, null), null);
  D.addQuestion(s, { question: "Name?", topic: "t".repeat(500) });
  assert.equal(s.turns[0].topic.length, 120);
  const t = D.answer(s, "  Ann  ", "leading");
  assert.equal(t.objection, "");
  assert.equal(t.a, "Ann");
});

test("people are found by id or name; sessions by id; ids are unique", () => {
  const cd = caseData();
  assert.equal(D.personOf(cd, "p1").name, "Ann Lee");
  assert.equal(D.personOf(cd, " ann lee ").id, "p1");
  assert.equal(D.personOf(cd, "nobody"), undefined);
  const a = D.start(cd, cd.people[0]), b = D.start(cd, cd.people[0]);
  assert.notEqual(a.id, b.id);
  assert.equal(D.find(cd, b.id), b);
  assert.equal(D.start(cd, cd.people[0], "anything").asking, "theirs");
});

test("the record is capped, and says so when the file has nothing on the person", () => {
  const cd = caseData();
  cd.timeline = Array.from({ length: 200 }, (_, i) => ({ date: "2025-01-01", event: `Ann Lee did thing number ${i} at length ${"x".repeat(100)}.` }));
  const r = D.record(cd, cd.people[0], 2000);
  assert.ok(r.length <= 2000, r.length);
  assert.match(r, /^Fact 1 /);
  const empty = { people: [{ id: "p9", name: "Zed Quill" }], timeline: [], exhibits: [] };
  assert.match(D.record(empty, empty.people[0]), /says nothing about this person/);
});

test("a review with no findings array still stores the summary", () => {
  const cd = caseData();
  const s = D.start(cd, cd.people[0]);
  const r = D.storeReview(s, { summary: "Fine." });
  assert.deepEqual(r.findings, []);
  assert.equal(r.summary, "Fine.");
  assert.match(D.reviewMessages(cd, s)[0].content, /never on what the facts should be/);
});

test("when we're the defendant (stored as DEFENDANT), the other side's questions come from the plaintiff's counsel", () => {
  for (const role of ["DEFENDANT", "defendant"]) {
    const cd = { ...caseData(), partyRole: role };
    const s = D.start(cd, cd.people[0], "theirs");
    assert.match(D.questionMessages(cd, s)[0].content, /counsel for the plaintiff \(Ann Lee\), the other side/, role);
  }
});

test("a small model's loose reply: 'done' as text, 'Turn 1' and 'Conflict' are read as meant", () => {
  assert.equal(D.isDone({ done: "false" }), false);
  assert.equal(D.isDone({ done: "true" }), true);
  assert.equal(D.isDone({ done: true }), true);
  assert.equal(D.isDone(null), false);
  const cd = caseData();
  const s = D.start(cd, cd.people[0]);
  D.addQuestion(s, { question: "When?", topic: "", done: false });
  D.answer(s, "April");
  const r = D.storeReview(s, { summary: "x", findings: [{ turn: "Turn 1", kind: "Conflict", note: "n", earlier: "", cite: "" }] });
  assert.deepEqual(r.findings.map(f => [f.turn, f.kind]), [[1, "conflict"]]);
});
