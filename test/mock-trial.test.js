const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/mock-trial");
const Demo = require("../modules/demo-cases");

const demo = () => JSON.parse(JSON.stringify(Demo.DEMO_CASES.pigs.data));
const ballot = (finding, conf = 4, extra = {}) => ({ votes: [{ claim: "Count 1", finding, confidence: conf, reason: "r" }], persuasive: [], weak: [], thoughts: "", ...extra });

test("a panel is varied, seeded, within bounds, and has no protected traits", () => {
  const a = M.randomPanel(12, M.seeded(7));
  const b = M.randomPanel(12, M.seeded(7));
  assert.deepEqual(a, b);
  assert.equal(a.length, 12);
  assert.equal(new Set(a.map(j => j.name)).size, 12);
  a.forEach(j => {
    assert.ok(j.age >= 18 && j.age <= 99 && j.proof >= 1 && j.proof <= 5 && Math.abs(j.institutions) <= 2 && Math.abs(j.lawsuits) <= 2);
    assert.deepEqual(Object.keys(j).sort(), ["age", "background", "id", "institutions", "lawsuits", "name", "occupation", "proof"]);
  });
  assert.deepEqual(M.normalizeJuror({ name: "", age: 7, proof: 9, institutions: "x" }, 2), { id: "j3", name: "Juror 3", age: 18, occupation: "", background: "", institutions: 0, lawsuits: 0, proof: 5 });
  assert.match(M.personaText(a[0]), /Trust in companies and institutions: .*Proof they need: /);
});

test("the brief, instructions and witnesses come from the case file", () => {
  const c = demo();
  const brief = M.brief(c);
  assert.match(brief, /^CASE: .* v\. Ulric Wolfe\. We represent the plaintiff\./);
  assert.match(brief, /CLAIMS AND THE PROOF FOR EACH ELEMENT:\nCount 1:/);
  assert.match(brief, /\[Admitted: Admitted in Defendant's Answer/);
  assert.match(brief, /EXHIBITS:\nExhibit 1:/);
  assert.doesNotMatch(M.brief(c, { admitted: ["Exhibit 2"] }), /Exhibit 1:/);
  assert.match(M.instructions(c), /preponderance of the evidence[\s\S]*Count 4 \(Defendant's claim\)/);
  const w = M.witnesses(c);
  assert.ok(w.some(p => p.name === "Ulric Wolfe" && p.side === "DEFENDANT" && p.role === "Party"));
  assert.match(M.witnessFile(c, w.find(p => p.name === "Ulric Wolfe")), /^WITNESS: Ulric Wolfe \(Party\)/);
  assert.match(M.evidenceRules(c), /Federal Rules of Evidence/);
});

test("prompts carry the persona, the closings and the other jurors in deliberation", () => {
  const c = demo();
  const j = M.randomPanel(1, M.seeded(1))[0];
  const first = M.ballotMessages(c, j, { closings: { ours: "OUR CLOSE", theirs: "THEIR CLOSE" } });
  assert.match(first[0].content, new RegExp(j.name));
  assert.match(first[1].content, /CLOSING FOR THE PLAINTIFF:\nOUR CLOSE[\s\S]*CLOSING FOR THE DEFENDANT:\nTHEIR CLOSE/);
  assert.doesNotMatch(first[1].content, /DELIBERATION/);
  const second = M.ballotMessages(c, j, { others: [{ name: "Sam", votes: [{ claim: "Count 1", finding: "not_proven", confidence: 2, reason: "No photo of the wolf" }] }] });
  assert.match(second[1].content, /DELIBERATION[\s\S]*Sam: Count 1 not proven \(2\/5\): No photo of the wolf/);
  assert.match(M.speechMessages(c, { side: "theirs" })[0].content, /counsel for the defendant \(Ulric Wolfe\)/);
});

test("ballots are cleaned so every claim has a vote or none", () => {
  const c = demo();
  const b = M.normalizeBallot(c, { votes: [{ claim: "count 2: stick house", finding: "proven", confidence: 9, reason: "x" }, { claim: "Count 1", finding: "maybe" }], persuasive: ["Exhibit 2", ""], weak: "no" });
  assert.deepEqual(b.votes.map(v => [v.claim, v.finding, v.confidence]), [["Count 1", null, 0], ["Count 2", "proven", 5], ["Count 3", null, 0], ["Count 4", null, 0]]);
  assert.deepEqual(b.persuasive, ["Exhibit 2"]);
  assert.deepEqual(b.weak, []);
});

test("the tally follows the verdict rule, and the debrief finds what to strengthen", () => {
  const c = demo();
  c.counts = c.counts.slice(0, 1);
  const ballots = [
    { name: "A", first: ballot("proven"), final: ballot("proven", 5, { persuasive: ["Exhibit 2 photo"], weak: ["No witness saw him blow"] }) },
    { name: "B", first: ballot("proven"), final: ballot("not_proven", 2, { weak: ["No witness saw him blow."] }) },
    { name: "C", first: ballot("proven"), final: ballot("proven", 4, { persuasive: ["Exhibit 2 photo"] }) }
  ];
  assert.deepEqual(M.tally(c, ballots, "unanimous").map(v => [v.result, v.proven, v.notProven]), [["hung", 2, 1]]);
  const v = M.tally(c, ballots, "majority");
  assert.equal(v[0].result, "proven");
  assert.equal(M.ourWin(c, v[0]), true);
  const d = M.debrief(c, ballots, v);
  assert.deepEqual(d.weak, [{ text: "No witness saw him blow", n: 2 }]);
  assert.deepEqual(d.persuasive, [{ text: "Exhibit 2 photo", n: 2 }]);
  assert.deepEqual(d.switched.map(s => [s.name, s.to]), [["B", "not_proven"]]);
  assert.deepEqual(d.unsure.map(s => s.name), ["B"]);
  assert.equal(M.verdictLine(v), "Count 1 proven 2–1");
  assert.equal(M.estimateCalls({ jurors: 6 }), 14);
});

test("the trial record marks struck answers, and runs are saved newest first, 10 kept", () => {
  const c = demo();
  const t = M.newTrial(c, { mode: "trial" });
  t.transcript.push({ role: "us", speaker: "Us", text: "Q?" }, { role: "witness", speaker: "Wolfe", text: "A.", stricken: true });
  assert.equal(M.recordText(t), "Us: Q?\nWolfe: [answer struck; the jury must disregard it]");
  for (let i = 0; i < 12; i++) M.save(c, { ...M.newTrial(c), id: `r${i}` });
  M.save(c, { ...M.newTrial(c), id: "r5" });
  assert.equal(c.mockTrials.length, 10);
  assert.deepEqual(c.mockTrials.slice(0, 2).map(r => r.id), ["r5", "r11"]);
  const msgs = M.examineMessages(c, { ...t, examining: "ours", witnessSide: "ours" }, M.witnesses(c)[0], "Isn't it true?");
  assert.match(msgs[0].content, /leading question on direct, which this is/);
  assert.match(msgs[1].content, /QUESTION FROM THE PLAINTIFF: Isn't it true\?/);
});
