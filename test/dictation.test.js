const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/dictation");

test("spoken words go in at the cursor with the right spacing and capital", () => {
  assert.deepEqual(D.insert("", 0, 0, "he called me"), { value: "He called me", caret: 12 });
  assert.deepEqual(D.insert("On May 1.", 9, 9, "he called"), { value: "On May 1. He called", caret: 19 });
  assert.equal(D.insert("I paid  rent", 7, 7, "the").value, "I paid the rent");
  assert.equal(D.insert("I paid.", 6, 6, "him").value, "I paid him.");
  assert.equal(D.insert("keep", 4, 4, "  ").value, "keep");
});

test("story facts are kept only when their quote is in the story, with usable dates", () => {
  const story = "On March 3 2025 I paid Bob $500 in cash. Two days later he stopped answering my calls.";
  const facts = D.facts({ facts: [
    { date: "2025-03-03", event: "I paid Bob $500 in cash.", quote: "I paid Bob $500 in cash" },
    { date: "2025-03-05", event: "Bob stopped answering my calls.", quote: "he stopped answering my calls" },
    { date: "soon", event: "Bob threatened me.", quote: "Bob threatened me" }
  ] }, story);
  assert.deepEqual(facts.map(f => [f.date, f.event]), [["2025-03-03", "I paid Bob $500 in cash."], ["2025-03-05", "Bob stopped answering my calls."]]);
  const m = D.storyMessages(story, { caseInfo: { plaintiff: "Ann", defendant: "Bob" }, timeline: [{ date: "2025-01-01", event: "Lease signed #[Exhibit 1]" }] }, { today: "2026-01-01" });
  assert.match(m[0].content, /don't give legal advice/);
  assert.match(m[1].content, /2025-01-01: Lease signed/);
  assert.doesNotMatch(m[1].content, /#\[/);
});

test("replies read aloud without markdown, with citations spoken", () => {
  assert.equal(D.speakable("## Next\n- **File** the [motion](http://x) by #[Exhibit 2, Pg 3]\n```js\ncode\n```"), "Next File the motion by (Exhibit 2, Pg 3)");
});
