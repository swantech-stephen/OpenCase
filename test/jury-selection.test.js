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

test("seats and strikes are clamped; seats beyond the count are kept only if something is written there", () => {
  const c = { jurySelection: { seats: 99, strikesEach: -4 } };
  const js = J.ensure(c);
  assert.equal(js.seats, 40);
  assert.equal(js.strikesEach, 0);
  assert.equal(J.ensure({ jurySelection: { strikesEach: 0 } }).strikesEach, 0, "zero strikes is a real setting");
  assert.equal(J.ensure({ jurySelection: { strikesEach: "" } }).strikesEach, 3);
  J.setJuror(c, 30, { name: "Lee" });
  c.jurySelection.seats = 6;
  const after = J.ensure(c).jurors.map(j => j.seat);
  assert.deepEqual(after, [1, 2, 3, 4, 5, 6, 30]);
});

test("setJuror ignores an unknown strike, keeps other answers, and returns null for a missing seat", () => {
  const c = {};
  J.setJuror(c, 1, { answers: { q1: "yes" }, strike: "cause" });
  const j = J.setJuror(c, 1, { answers: { q2: "no" }, strike: "banana" });
  assert.deepEqual(j.answers, { q1: "yes", q2: "no" });
  assert.equal(j.strike, "cause");
  assert.equal(J.setJuror(c, 50, { name: "x" }), null);
});

test("the other side's strikes: too many, and a reminder about Batson when they've struck two", () => {
  const c = { jurySelection: { seats: 6, strikesEach: 1 } };
  J.setJuror(c, 1, { name: "Ana", strike: "them" });
  J.setJuror(c, 2, { strike: "them" });
  const w = J.warnings(c);
  assert.ok(w.some(x => x.level === "info" && /The other side has used 2 strikes/.test(x.text)));
  assert.ok(w.some(x => /Seat 1 \(Ana\), Seat 2/.test(x.text)));
  assert.ok(!w.some(x => x.level === "error"), "their strikes don't need our reasons");
});

test("a strike for cause needs a reason, but a vague one is only flagged on our own strikes", () => {
  const c = {};
  J.setJuror(c, 1, { strike: "cause", reason: "" });
  J.setJuror(c, 2, { strike: "cause", reason: "just a feeling" });
  const t = J.warnings(c).map(x => x.text).join("\n");
  assert.match(t, /Seat 1: no reason/);
  assert.doesNotMatch(t, /Seat 2/);
});

test("mock trial questions: capped, the unsure claims once each, and question ids stay unique", () => {
  const weak = Array.from({ length: 6 }, (_, i) => ({ text: `weak ${i}`, n: 1 }));
  const c = { mockTrials: [{ debrief: { weak, gaps: [], unsure: [{ claim: "Count 1: Breach of Contract" }, { claim: "Count 1: Breach of Contract" }] } }] };
  const qs = J.fromMockTrial(c);
  assert.equal(qs.filter(q => /troubled/.test(q.text)).length, 4);
  assert.match(qs.at(-1).text, /a claim for breach of contract\?/);
  assert.match(qs[0].why, /named by 1 juror\)/);
  const added = J.addQuestions(c, qs);
  assert.equal(new Set(added.map(q => q.id)).size, added.length);
  assert.ok(added.every(q => q.source === "mock trial"));
});

test("the CSV quotes everything, and the summary leaves out blank answers", () => {
  const c = { jurySelection: { seats: 1 } };
  const [q] = J.addQuestions(c, ['Say "hi"']);
  J.setJuror(c, 1, { name: 'A, "B"', answers: { [q.id]: "" }, notes: "line1\nline2" });
  const csv = J.csv(c);
  assert.match(csv, /"Q1: Say ""hi"""/);
  assert.match(csv, /"A, ""B"""/);
  assert.ok(csv.endsWith("\r\n"));
  const s = J.summary(c);
  assert.deepEqual(s.jurors[0].answers, {});
  assert.equal(s.jurors[0].strike, "Not struck");
});
