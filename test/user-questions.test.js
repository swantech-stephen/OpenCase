const test = require("node:test");
const assert = require("node:assert/strict");
const Q = require("../modules/user-questions");

test("reading never changes the case", () => {
  const data = {};
  Q.list(data); Q.open(data); Q.counts(data); Q.contextBlock(data); Q.priorAnswer(data, "Whose phone number is 555-0100?");
  assert.deepEqual(data, {});
});

test("the same question is merged, an answered one comes back at once", () => {
  const data = {};
  const a = Q.ask(data, { text: "Whose phone number is 555-0100 in Exhibit 10?", about: "Exhibit 10", choices: ["Mine", "My landlord's"], by: "Subagent: texts" }, 1000);
  assert.equal(a.question.id, "Q1");
  assert.equal(a.merged, false);
  const b = Q.ask(data, { text: "whose phone number is 555-0100 in exhibit 10", about: "Exhibit 10", choices: ["My sister's"], by: "Chat" });
  assert.equal(b.merged, true);
  assert.equal(b.question.asks, 2);
  assert.deepEqual(b.question.askedBy, ["Subagent: texts", "Chat"]);
  assert.deepEqual(b.question.choices, ["Mine", "My landlord's", "My sister's"]);
  // A different question about something else is its own
  assert.equal(Q.ask(data, { text: "When did the landlord change the locks?", about: "Fact 4" }).question.id, "Q2");
  assert.equal(Q.counts(data).open, 2);

  assert.ok(Q.answer(data, "Q1", "").error);
  Q.answer(data, "Q1", "My landlord's work phone", 2000);
  assert.equal(Q.counts(data).open, 1);
  const again = Q.ask(data, { text: "Whose phone number is 555-0100 in Exhibit 10?", about: "Exhibit 10" });
  assert.equal(again.answered.answer, "My landlord's work phone");
  assert.equal(Q.list(data).length, 2, "nothing new is queued");
  assert.match(Q.contextBlock(data), /555-0100[\s\S]*My landlord's work phone/);
  assert.match(Q.statementOf(Q.get(data, "Q1")), /Exhibit 10\)\nMy landlord's work phone/);

  Q.dismiss(data, "Q2");
  assert.equal(Q.counts(data).open, 0);
  Q.reopen(data, "Q2");
  assert.equal(Q.counts(data).open, 1);
  assert.ok(Q.ask(data, { text: "Who?" }).error, "too short to be a question");
});

test("similar questions about different items stay separate", () => {
  const data = {};
  Q.ask(data, { text: "Who wrote the note on this page?", about: "Exhibit 3, Pg 1" });
  const r = Q.ask(data, { text: "Who wrote the note on this page?", about: "Exhibit 7, Pg 2" });
  assert.equal(r.merged, false, "the same words about another item are another question");
  const s = Q.ask(data, { text: "Who wrote the handwritten note on this page?", about: "Exhibit 7, Pg 2" });
  assert.equal(s.merged, true, "alike and about the same item merge");
  assert.ok(Q.similarity("Who wrote the note?", "Who wrote the handwritten note?") >= 0.6);
});
