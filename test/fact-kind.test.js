const test = require("node:test");
const assert = require("node:assert");
const F = require("../modules/fact-kind");

const story = 'On March 3, 2025 Bob Ray came to my house and took my car from the driveway. He said "it is mine now". I felt robbed.\n\nTwo days later I paid $300 for a rental car.';

test("an entry is plain, atomic or testimony, and testimony gets an id", () => {
  const t = { event: story };
  assert.equal(F.kindOf(t), "");
  assert.equal(F.setKind(t, "testimony"), "testimony");
  assert.ok(t.tid);
  assert.equal(F.setKind(t, "nonsense"), "");
  assert.equal(F.kindOf({ kind: "atomic" }), "atomic");
  assert.equal(F.kindOf("a string entry"), "");
});

test("a long account is read in parts that break at paragraphs and sentences, losing nothing", () => {
  assert.deepEqual(F.parts(story), [story]);
  const long = Array.from({ length: 40 }, (_, i) => `Paragraph ${i + 1}. ${"Something happened that day. ".repeat(8)}`).join("\n\n");
  const parts = F.parts(long);
  assert.ok(parts.length > 3);
  assert.ok(parts.every(p => p.length <= F.PART_SIZE * 1.5));
  for (let i = 1; i <= 40; i++) assert.ok(parts.some(p => p.includes(`Paragraph ${i}.`)));
  assert.ok(parts.every(p => /[.!?]$/.test(p)));
  assert.deepEqual(F.parts(""), []);
});

test("the request says whose account it is and what an atomic fact is", () => {
  const m = F.messages(story, { speaker: "Ann Lee", otherSide: "Bob Ray", known: ["Bob Ray owns a tow truck."] });
  assert.match(m[0].content, /ONE sentence stating ONE thing/);
  assert.match(m[0].content, /"I", "me" and "my" mean Ann Lee/);
  assert.match(m[0].content, /"admitted" or "denied"/);
  assert.match(m[0].content, /no legal advice/);
  assert.ok(m[1].content.includes("Already in the chronology:\n- Bob Ray owns a tow truck."));
  assert.ok(m[1].content.endsWith(story));
});

test("facts are kept only when their quote is in the account, without repeats or ones already in the case", () => {
  const facts = F.clean({ facts: [
    { date: "2025-03-03", fact: "Bob Ray took Ann Lee's car from Ann Lee's driveway on March 3, 2025.", quote: "took my car from the driveway" },
    { date: "2025-03-03", fact: "Bob Ray took Ann Lee's car from Ann Lee's driveway on March 3, 2025.", quote: "took my car from the driveway" },
    { date: "", fact: "Bob Ray had no right to the car.", quote: "he had no right" },
    { date: "March 5", fact: "Ann Lee paid $300 for a rental car.", quote: "I paid $300 for a rental car" },
    { date: "", fact: "Bob Ray owns a tow truck.", quote: "Bob Ray came to my house" }
  ] }, story, ["Bob Ray owns a tow truck."]);
  assert.deepEqual(facts.map(f => [f.date, f.event]), [
    ["2025-03-03", "Bob Ray took Ann Lee's car from Ann Lee's driveway on March 3, 2025."],
    ["", "Ann Lee paid $300 for a rental car."]
  ]);
});

test("accepted facts go right after their testimony, tagged atomic, and a second batch follows the first", () => {
  const cd = { timeline: [{ event: "Earlier fact" }, { event: story, kind: "testimony", servedBy: "PLAINTIFF" }, { event: "Later fact" }] };
  const t = cd.timeline[1];
  const first = F.suggest(t, [{ date: "2025-03-03", event: "Fact A.", quote: "q" }, { date: "", event: "Fact B.", quote: "q" }]);
  assert.equal(first.length, 2);
  assert.equal(cd.timeline.length, 3);
  assert.deepEqual(F.accept(cd, 1, [first[0].id]), { added: 1, at: 2 });
  assert.equal(F.dismiss(t, first[1].id), true);
  // Splitting again doesn't suggest what was added or dismissed
  const again = F.suggest(t, [{ date: "", event: "Fact A.", quote: "q" }, { date: "", event: "Fact B.", quote: "q" }, { date: "", event: "Fact C.", quote: "q" }]);
  assert.deepEqual(again.map(a => a.event), ["Fact C."]);
  assert.deepEqual(F.accept(cd, 1), { added: 1, at: 3 });
  assert.deepEqual(cd.timeline.map(x => x.event), ["Earlier fact", story, "Fact A.", "Fact C.", "Later fact"]);
  assert.deepEqual(cd.timeline[2], { date: "2025-03-03", event: "Fact A.", status: "Pending", response: "", servedBy: "PLAINTIFF", kind: "atomic", fromTestimony: t.tid });
  assert.equal(F.madeFrom(cd, t), 2);
  assert.ok(F.accept(cd, 1).error);
  assert.ok(F.accept(cd, 0).error);
});
