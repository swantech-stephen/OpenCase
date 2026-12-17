const test = require("node:test");
const assert = require("node:assert/strict");
const JR = require("../modules/judge-review");

const DRAFT = `<h2>MOTION TO COMPEL</h2>
<p>Plaintiff moves the Court to compel Defendant to answer Interrogatories 3 and 7.</p>
<p>On March 4, 2024, Defendant served answers that said only "see documents." (Ex. 3 at 2)</p>
<p>Defendant's manager told Plaintiff on April 2, 2024 that the ledger existed.</p>
<p>WHEREFORE, Plaintiff respectfully asks the Court to order full answers within 14 days.</p>`;

test("paragraphs are numbered and headings are marked", () => {
  const p = JR.paragraphs(DRAFT);
  assert.equal(p.length, 5);
  assert.deepEqual(p.map(x => x.heading), [true, false, false, false, false]);
  assert.equal(p[2].n, 3);
  assert.match(p[2].text, /see documents\.\" \(Ex\. 3 at 2\)/);
});

test("plain checks: an uncited fact, no law cited; relief is found", () => {
  const { issues } = JR.plainChecks(JR.paragraphs(DRAFT));
  assert.deepEqual(issues.map(i => [i.paragraph, i.kind]), [[0, "rule"], [4, "cite"]]);
  const none = JR.plainChecks(JR.paragraphs("<p>Defendant is wrong about everything and the Court should see that, under Rule 37.</p>"));
  assert.ok(none.issues.some(i => i.kind === "relief"));
  assert.ok(!none.issues.some(i => i.kind === "rule"));
});

test("pieces never split a paragraph; replies are kept only for their own paragraphs", () => {
  const paras = JR.paragraphs(DRAFT);
  const pieces = JR.chunks(paras, 120);
  assert.ok(pieces.length > 1);
  assert.equal(pieces.flat().length, paras.length);
  const piece = pieces[0];
  const kept = JR.normalize({ issues: [
    { paragraph: piece[0].n, kind: "rule", problem: "No rule for compelling answers.", fix: "Cite the rule." },
    { paragraph: 99, kind: "fact", problem: "Made up.", fix: "" },
    { paragraph: piece[0].n, kind: "nonsense", problem: "Unclear ask.", fix: "Say it plainly." }
  ] }, piece);
  assert.deepEqual(kept.map(k => k.kind), ["rule", "other"]);
  const msg = JR.messages(piece, { title: "Motion to Compel" });
  assert.match(msg[1].content, /^\[1\] \(heading\) MOTION TO COMPEL/);
});

test("their likely arguments keep an answer only when it points at a real fact", () => {
  const facts = JR.factList({ timeline: [{ date: "2024-04-02", event: "Manager said the ledger exists." }, { event: " " }] });
  assert.deepEqual(facts, [{ n: 1, text: "2024-04-02: Manager said the ledger exists." }]);
  const opp = JR.normalizeOpposition({ arguments: [
    { argument: "The documents answer the interrogatory under Rule 33(d).", strength: "strong", answer: "The manager admitted a ledger that wasn't produced.", fact: 1 },
    { argument: "Plaintiff never conferred in good faith.", strength: "huge", answer: "We sent a letter.", fact: 7 }
  ] }, facts);
  assert.equal(opp[0].fact, "2024-04-02: Manager said the ledger exists.");
  assert.equal(opp[1].strength, "moderate");
  assert.equal(opp[1].answer, "");
  const review = JR.merge([{ paragraph: 0, kind: "rule", problem: "No rule.", fix: "x", source: "check" }], [{ paragraph: 3, kind: "fact", problem: "Weak.", fix: "y", source: "ai" }, { paragraph: 3, kind: "fact", problem: "Weak.", fix: "y", source: "ai" }], opp, { at: "t" });
  assert.equal(review.issues.length, 2);
  assert.equal(review.issues[1].id, "jr2");
  assert.deepEqual(JR.counts(review), { open: 2, unanswered: 1 });
});
