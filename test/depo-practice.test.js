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
