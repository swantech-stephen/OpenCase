const test = require("node:test");
const assert = require("node:assert");
const E = require("../modules/exam-outlines");

const sample = () => ({
  partyRole: "Plaintiff", caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Rayburn" },
  people: [{ id: "p1", name: "Bob Rayburn", role: "Party", contact: "Defendant" }, { id: "p2", name: "Carol Diaz", role: "Witness" }, { id: "p3", name: "Dan Law", role: "Counsel" }],
  timeline: [{ date: "2024-01-02", event: "Bob Rayburn signed the lease with Ann Lee." }, { date: "2024-03-01", event: "Carol Diaz saw Rayburn change the locks" }],
  exhibits: [{ id: "Exhibit 1", pages: [{ rawText: "Lease signed by Bob Rayburn" }, { rawText: "rent schedule" }] }],
  interrogatories: [{ text: "Who changed the locks?", response: "Rayburn did not change the locks", servedBy: "Plaintiff" }]
});

test("witnesses get cross for the other side's party and direct for the rest, without changing the case", () => {
  const c = sample(), before = JSON.stringify(c);
  const w = E.witnesses(c);
  assert.deepStrictEqual(w.map(x => [x.name, x.kind]), [["Bob Rayburn", "cross"], ["Carol Diaz", "direct"]]);
  E.build(c, "p1"); E.build(c, "p2"); E.text(E.build(c, "p1"));
  assert.strictEqual(JSON.stringify(c), before);
});

test("a cross outline asks one fact at a time and cites the record", () => {
  const o = E.build(sample(), "Bob Rayburn");
  assert.strictEqual(o.kind, "cross");
  const all = o.topics.flatMap(t => t.questions);
  assert.ok(all.some(q => q.text === "On 2024-01-02, Bob Rayburn signed the lease with Ann Lee, correct?" && q.source === "Chronology 1"));
  assert.ok(all.some(q => q.source === "Chronology 2"), "the surname finds the second entry");
  assert.ok(all.some(q => /Exhibit 1, page 1/.test(q.text)));
  assert.ok(!all.some(q => /page 2/.test(q.text)), "only pages that mention the witness");
  assert.ok(all.some(q => /under oath/.test(q.text) && q.source === "Our Interrogatory 1"));
});

test("a direct outline asks open questions and lays exhibit foundation", () => {
  const o = E.build(sample(), "p1", { kind: "direct" });
  const all = o.topics.flatMap(t => t.questions).map(q => q.text);
  assert.ok(all.includes("What happened?"));
  assert.ok(all.includes("I'm showing you what has been marked Exhibit 1. Do you recognize it?"));
  assert.ok(!all.some(t => /correct\?$/.test(t)), "no leading questions on direct");
});

test("added, removed and asked questions persist across rebuilds; bad input is refused", () => {
  const c = sample();
  const first = E.build(c, "p2").topics[1].questions;
  assert.ok(E.addQuestion(c, "p2", { text: "  " }).error);
  const added = E.addQuestion(c, "p2", { topic: "Locks", text: "Who else was there?", source: "Chronology 2" });
  assert.strictEqual(E.addQuestion(c, "p2", { topic: "Locks", text: "Who else was there?" }).duplicate, true);
  E.check(c, "p2", first[0].id);
  E.removeQuestion(c, "p2", first[1].id);
  E.note(c, "p2", first[0].id, "She hesitated");
  const o = E.build(c, "p2");
  const all = o.topics.flatMap(t => t.questions);
  assert.ok(all.find(q => q.id === first[0].id).done);
  assert.strictEqual(all.find(q => q.id === first[0].id).note, "She hesitated");
  assert.ok(!all.some(q => q.id === first[1].id));
  assert.ok(all.some(q => q.id === added.question.id && q.added));
  E.removeQuestion(c, "p2", added.question.id);
  assert.ok(!E.build(c, "p2").topics.flatMap(t => t.questions).some(q => q.id === added.question.id));
  E.restoreAll(c, "p2");
  assert.ok(E.build(c, "p2").topics.flatMap(t => t.questions).some(q => q.id === first[1].id));
  assert.ok(E.setKind(c, "p2", "sideways").error);
  assert.strictEqual(E.setKind(c, "p2", "cross").kind, "cross");
  assert.strictEqual(E.build(c, "p2").kind, "cross");
  assert.ok(E.build(c, "nobody").error);
});

test("the printable outline escapes what it shows", () => {
  const c = sample();
  E.addQuestion(c, "p2", { text: "<script>x</script>?" });
  const h = E.html(E.build(c, "p2"), "Lee v. Rayburn");
  assert.ok(h.includes("&lt;script&gt;") && !h.includes("<script>"));
  assert.ok(h.startsWith("<h1>Direct examination of Carol Diaz</h1>"));
});
