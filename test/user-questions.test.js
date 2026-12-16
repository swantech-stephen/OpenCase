const test = require("node:test");
const assert = require("node:assert");
const Q = require("../modules/user-questions.js");
const Testimony = require("../modules/testimony.js");

test("asking queues a question; the same one again is merged, with its choices and work added", () => {
  const c = {};
  const a = Q.ask(c, { question: "Whose handwriting is on Exhibit 4, Pg 2?", about: { ref: "Exhibit 4, Pg 2" }, choices: ["Mine", "The landlord's"], askedBy: "Subagent 1", resume: { task: "finish fact 12" } });
  assert.ok(a.question && !a.merged);
  const b = Q.ask(c, { question: "whose handwriting is on exhibit 4 pg 2", about: { ref: "Exhibit 4, Pg 2" }, choices: ["the landlord's", "The manager's"], askedBy: "Subagent 2", resume: { task: "finish RFA 3" } });
  assert.ok(b.merged);
  assert.strictEqual(Q.open(c).length, 1);
  const q = Q.open(c)[0];
  assert.strictEqual(q.asks, 2);
  assert.deepStrictEqual(q.choices, ["Mine", "The landlord's", "The manager's"]);
  assert.deepStrictEqual(q.askedBy, ["Subagent 1", "Subagent 2"]);
  assert.deepStrictEqual(q.resume.map(r => r.task), ["finish fact 12", "finish RFA 3"]);
  // Reworded but about the same item and mostly the same words: merged too
  assert.ok(Q.ask(c, { question: "Exhibit 4, Pg 2: whose handwriting is it, do you know?", about: { ref: "Exhibit 4, Pg 2" } }).merged);
  // Same item, different question: not merged
  Q.ask(c, { question: "Who sent the texts in Exhibit 10?", about: { ref: "Exhibit 10" } });
  assert.ok(!Q.ask(c, { question: "When were the texts in Exhibit 10 sent?", about: { ref: "Exhibit 10" } }).merged);
  // A different item is a different question
  assert.ok(!Q.ask(c, { question: "Whose handwriting is on Exhibit 9?", about: { ref: "Exhibit 9" } }).merged);
  assert.strictEqual(Q.counts(c).open, 4);
});

test("answering returns what to save and the work to resume; asking again returns the answer", () => {
  const c = {};
  const { question } = Q.ask(c, { question: "Which phone number was yours in 2024?", about: { ref: "Exhibit 10", label: "Exhibit 10" }, resume: { nightShift: "contradictions" } });
  assert.match(Q.answer(c, question.id, "  ").error, /answer/);
  const out = Q.answer(c, question.id, "555-0100, the second phone");
  assert.strictEqual(out.question.status, "answered");
  assert.deepStrictEqual(out.resume, [{ nightShift: "contradictions" }]);
  assert.strictEqual(out.statement.question, "Which phone number was yours in 2024?");
  assert.strictEqual(out.note, "Exhibit 10: Which phone number was yours in 2024? 555-0100, the second phone");
  assert.match(Q.answer(c, question.id, "again").error, /already/);
  const again = Q.ask(c, { question: "Which phone number was yours in 2024?" });
  assert.ok(again.alreadyAnswered);
  assert.strictEqual(again.question.answer, "555-0100, the second phone");
  assert.strictEqual(Q.counts(c).open, 0);
  // Saved on My statements with its question, and as a kept Case memory note
  Testimony.record(c, out.statement.text, { source: "questions", force: true, question: out.statement.question });
  Testimony.addNote(c, out.note, { by: "person", source: "Questions for you" });
  assert.strictEqual(c.testimony[0].question, "Which phone number was yours in 2024?");
  assert.strictEqual(c.testimony[0].source, "questions");
  assert.strictEqual(Testimony.kept(c).length, 1);
  assert.match(Testimony.contextBlock(c), /Asked "Which phone number was yours in 2024\?": 555-0100/);
});

test("the resume prompt, dismiss and reopen, and the context block of what is waiting", () => {
  const c = {};
  const { question } = Q.ask(c, { question: "Who is \"Big Mike\" in the texts?", about: { ref: "Exhibit 10" }, resume: { task: "finish the people list" } });
  assert.match(Q.contextBlock(c), /QUESTIONS ALREADY WAITING[\s\S]*\(Exhibit 10\) Who is "Big Mike"/);
  Q.answer(c, question.id, "My neighbor Michael Ortiz");
  assert.match(Q.resumePrompt(question, "finish the people list"), /answered your question "Who is "Big Mike" in the texts\?" \(about Exhibit 10\): My neighbor Michael Ortiz\nUse that answer and pick up where you stopped: finish the people list/);
  assert.strictEqual(Q.contextBlock(c), "");
  Q.reopen(c, question.id);
  assert.strictEqual(Q.open(c).length, 1);
  assert.ok(Q.dismiss(c, question.id).question);
  assert.strictEqual(Q.open(c).length, 0);
  assert.match(Q.ask(c, { question: "?" }).error, /question/);
});
