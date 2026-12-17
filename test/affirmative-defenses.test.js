// Affirmative defenses (#614): finding them in the Answer, reading each, and the discovery and motion drafts.
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../modules/affirmative-defenses");

const HEADED = [
  "IN THE SUPERIOR COURT\nANSWER\n1. Admitted.\n2. Denied.\nAFFIRMATIVE DEFENSES\nFIRST AFFIRMATIVE DEFENSE\nPlaintiff's claims are barred by the statute of limitations.",
  "SECOND AFFIRMATIVE DEFENSE: Waiver\nPlaintiff waived any claim when she signed the move-out form on March 3, 2025 and accepted the $200 refund check.\nTHIRD DEFENSE\nPlaintiff failed to state a claim upon which relief can be granted.\nFOURTH AFFIRMATIVE DEFENSE\nAccord and satisfaction.\nFIFTH AFFIRMATIVE DEFENSE\nDefendant reserves the right to assert additional defenses as they become known through discovery.\nWHEREFORE, Defendant prays that the Complaint be dismissed.\nRespectfully submitted,"
].map(rawText => ({ rawText }));

const caseWith = (pages, counts) => ({ answer: { id: "Answer", pages }, counts: counts || [{ title: "Conversion" }, { title: "Negligence" }] });

test("headed defenses are found with their pages, and the answer's numbered paragraphs before them are not", () => {
  const d = A.parse(HEADED);
  assert.deepEqual(d.map(x => x.heading), ["FIRST AFFIRMATIVE DEFENSE", "SECOND AFFIRMATIVE DEFENSE: Waiver", "THIRD DEFENSE", "FOURTH AFFIRMATIVE DEFENSE", "FIFTH AFFIRMATIVE DEFENSE"]);
  assert.deepEqual(d.map(x => x.page), [1, 2, 2, 2, 2]);
  assert.equal(d[1].name, "Waiver");
  assert.match(d[1].text, /move-out form/);
  assert.ok(!d.some(x => /WHEREFORE|Respectfully/.test(x.text)));
});

test("a numbered list under a defenses heading is read too", () => {
  const d = A.parse([{ rawText: "DEFENSES\n1. The claim is barred by laches.\n2. Plaintiff failed to mitigate her damages by\nrenting another unit.\nCERTIFICATE OF SERVICE" }]);
  assert.equal(d.length, 2);
  assert.match(d[1].text, /mitigate her damages by renting another unit/);
});

test("each defense is matched and flagged: bare, not a defense, reservation, and a contract defense to tort counts", () => {
  const r = A.analyze(caseWith(HEADED));
  const by = h => r.defenses.find(x => x.heading.startsWith(h));
  assert.equal(by("FIRST").kind, "limitations");
  assert.deepEqual(by("FIRST").flags.map(f => f.id), ["bare"]);
  assert.ok(by("FIRST").elements.length >= 2);
  assert.equal(by("SECOND").kind, "waiver");
  assert.deepEqual(by("SECOND").flags, []);
  assert.equal(by("SECOND").facts.length, 1);
  assert.deepEqual(by("THIRD").flags.map(f => f.id), ["not-defense"]);
  assert.deepEqual(by("FOURTH").flags.map(f => f.id), ["bare", "mismatch"]);
  assert.deepEqual(by("FIFTH").flags.map(f => f.id), ["reservation"]);
  assert.equal(r.flagged, 4);
});

test("a contract defense is no mismatch when there's a contract count", () => {
  const r = A.analyze(caseWith(HEADED, [{ title: "Breach of the lease" }, { title: "Conversion" }]));
  assert.ok(!r.defenses.find(x => x.kind === "accord").flags.some(f => f.id === "mismatch"));
});

test("no Answer, or no defenses section, says so", () => {
  assert.match(A.analyze({}).error, /no Answer/);
  assert.match(A.analyze(caseWith([{ rawText: "ANSWER\n1. Denied.\nWHEREFORE" }])).error, /No affirmative defenses/);
});

test("contention discovery names the defense and quotes it", () => {
  const d = A.analyze(caseWith(HEADED)).defenses[0];
  const q = A.discoveryFor(d);
  assert.match(q.interrogatory, /^State every fact that supports the FIRST AFFIRMATIVE DEFENSE \(Statute of limitations\)/);
  assert.match(q.rfp, /statute of limitations/);
});

test("the motion to strike cites the rule for the court and lists each defense with its page", () => {
  const flagged = A.analyze(caseWith(HEADED)).defenses.filter(d => d.flags.length);
  const us = A.motionBody(flagged, { law: "US", filer: "Avery Stone", other: "Harbor Storage LLC" });
  assert.match(us, /Fed\. R\. Civ\. P\. 12\(f\)/);
  assert.match(us, /Answer, Pg 2/);
  assert.equal((us.match(/<li>/g) || []).length, 4);
  assert.match(A.motionBody(flagged, { law: "GA" }), /9-11-12\(f\)/);
  assert.ok(!/<script/i.test(A.motionBody([{ heading: "<script>x</script>", kindName: "", text: "", page: 1, flags: [] }])));
});
