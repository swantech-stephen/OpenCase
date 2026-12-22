const test = require("node:test");
const assert = require("node:assert");
global.Jurisdictions = require("../modules/jurisdictions");
global.People = require("../modules/people");
const F = require("../modules/exhibit-foundation");

const caseData = () => ({
  plaintiff: "Ann Lee", defendant: "Bob Ray", partyRole: "plaintiff",
  caseInfo: { jurisdiction: "US" },
  people: [{ id: "p1", name: "Ann Lee", role: "Party" }, { id: "p2", name: "Bob Ray", role: "Party" }],
  timeline: [{ date: "2025-01-02", event: "Defendant admits that Exhibit 2, the lease, is genuine.", status: "Admitted" }],
  exhibits: [
    { id: "Exhibit 1", userDescription: "Texts with Bob Ray", messageImport: { source: "iMessage" }, pages: [{ rawText: "Bob Ray: I'll pay you Friday" }] },
    { id: "Exhibit 2", userDescription: "Signed lease", pages: [{ rawText: "Lease signed by Bob Ray" }] }
  ]
});

test("guesses the kind and lists what's missing", () => {
  const cd = caseData();
  const b = F.build(cd, cd.exhibits[0]);
  assert.equal(b.type, "messages");
  assert.ok(b.gaps.length >= 1);
  assert.ok(b.authRule.includes("901"));
  assert.ok(b.questions.length > 0);
});

test("an admission that the exhibit is genuine counts", () => {
  const cd = caseData();
  const b = F.build(cd, cd.exhibits[1]);
  assert.ok(b.admitted.length === 1);
});

test("set records the choices and they show in build", () => {
  const cd = caseData();
  F.set(cd.exhibits[0], { witness: "p1", hearsay: "party" });
  const b = F.build(cd, cd.exhibits[0]);
  assert.equal(b.witness.name, "Ann Lee");
  assert.ok(b.hearsay.find(h => h.chosen && h.id === "party"));
  assert.ok(b.questions.some(q => q.includes("Exhibit 1")));
  assert.equal(F.report(cd).length, 2);
});

test("Georgia uses its own code and says the values are unchecked", () => {
  const cd = caseData();
  cd.caseInfo = { jurisdiction: "GA" };
  const b = F.build(cd, cd.exhibits[0]);
  assert.ok(/24-9-901/.test(b.authRule), b.authRule);
  assert.ok(b.rulesNote);
});

test("the kind is guessed from whole words in the name", () => {
  const g = name => F.guessType({ name });
  assert.strictEqual(g("Billy at the park.jpg"), "photo");
  assert.strictEqual(g("context notes"), "other");
  assert.strictEqual(g("Witness statement of Ann"), "other");
  assert.strictEqual(g("Bank statement March"), "business");
  assert.strictEqual(g("Promissory note"), "signed");
  assert.strictEqual(g("Text messages with Bob"), "messages");
});

test("the witnesses for an exhibit are the people its own pages name", () => {
  const c = caseData();
  c.people.push({ id: "p3", name: "Carol Diaz", role: "Witness" }, { id: "p4", name: "Dan Ortiz", role: "Other" });
  c.exhibits = [
    { id: "Exhibit 1", pages: [{ rawText: "Inspection report signed by Carol Diaz." }] },
    { id: "Exhibit 2", pages: [{ rawText: "A letter from Dan Ortiz." }] }
  ];
  c.timeline.push({ date: "2025-02-01", event: "Dan Ortiz called about Exhibit 1.", status: "Pending" });
  const one = F.witnesses(c, c.exhibits[0]), two = F.witnesses(c, c.exhibits[1]);
  assert.deepEqual(one.filter(w => w.mentioned).map(w => w.name), ["Carol Diaz"]);
  // Dan Ortiz is named on Exhibit 2 only; a fact that names him next to "Exhibit 1" doesn't make him its witness
  assert.deepEqual(two.filter(w => w.mentioned).map(w => w.name), ["Dan Ortiz"]);
  assert.ok(!one.some(w => w.name === "Dan Ortiz"));
  // The report agrees with building each exhibit on its own
  assert.deepEqual(F.report(c).map(r => r.gaps), c.exhibits.map(ex => F.build(c, ex).gaps));
});
