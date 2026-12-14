const test = require("node:test");
const assert = require("node:assert");
const J = require("../modules/jury-selection");

test("the seat chart fills to the number of seats and keeps answers, strikes and reasons", () => {
  const c = {};
  const js = J.ensure(c);
  assert.equal(js.jurors.length, 12);
  assert.equal(js.strikesEach, 3);
  const [q] = J.addQuestions(c, J.STANDARD);
  assert.equal(J.addQuestions(c, [J.STANDARD[0].text]).length, 0, "the same question isn't added twice");
  J.setJuror(c, 2, { name: "Pat", answers: { [q.id]: "Knows the defendant's manager" }, strike: "cause", reason: "Knows a witness" });
  assert.equal(c.jurySelection.jurors[1].name, "Pat");
  assert.match(J.csv(c), /"2","Pat","","Knows the defendant's manager","","","","","For cause","Knows a witness"/);
  assert.equal(J.seated(c, 6).map(j => j.seat).join(","), "1,3,4,5,6,7");
});

test("warnings: a reason naming a protected trait, no reason, a vague reason, and too many strikes", () => {
  const c = { jurySelection: { seats: 8, strikesEach: 2 } };
  J.setJuror(c, 1, { strike: "us", reason: "She is a woman and will side with the plaintiff" });
  J.setJuror(c, 2, { strike: "us", reason: "" });
  J.setJuror(c, 3, { strike: "us", reason: "gut feeling" });
  J.setJuror(c, 4, { strike: "us", reason: "Said she distrusts all landlords (Q2)" });
  const w = J.warnings(c).map(x => x.text).join("\n");
  assert.match(w, /You have used 4 strikes; each side gets 2/);
  assert.match(w, /Seat 1: the reason mentions race, sex, religion or national origin/);
  assert.match(w, /Seat 2: no reason written down/);
  assert.match(w, /Seat 3: "gut feeling" alone is a weak reason/);
  assert.doesNotMatch(w, /Seat 4/);
});

test("questions from the mock trial's weak points and proof gaps", () => {
  const c = { mockTrials: [{ id: "t", debrief: { weak: [{ text: "No receipt for the repair", n: 3 }], gaps: [{ claim: "Count 1", element: "The landlord received notice.", status: "none" }], unsure: [] } }] };
  const qs = J.fromMockTrial(c);
  assert.equal(qs.length, 2);
  assert.match(qs[0].text, /No receipt for the repair/);
  assert.match(qs[1].text, /whether the landlord received notice/);
  assert.equal(J.fromMockTrial({}).length, 0);
});
