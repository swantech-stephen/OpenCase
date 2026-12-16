const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/speeches");
const B = require("../modules/case-board"), D = require("../modules/case-documents");
const P = require("../modules/presentation"), X = require("../modules/production-export");

function sample() {
  const c = { partyRole: "Plaintiff", caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Rayburn" },
    counts: [{ id: "c1", title: "Breach of contract", description: "", answer: "", servedBy: "PLAINTIFF" }],
    people: [{ id: "p1", name: "Carol Diaz", role: "Witness", notes: "She saw the locks changed" }],
    timeline: [{ date: "2024-03-01", event: "Rayburn changed the locks", status: "Pending" }, { date: "2024-01-02", event: "The parties signed the lease", status: "Admitted" }] };
  D.add(c, { name: "Lease.pdf", description: "The signed lease", pages: [{ rawText: "lease" }] }, "exhibits");
  D.add(c, { name: "Photo.jpg", description: "Photo of the new lock", pages: [{ rawText: "lock" }] }, "exhibits");
  const e1 = B.addElement(c, "c1", "A contract existed"), e2 = B.addElement(c, "c1", "They breached it");
  const [x1, x2] = D.exhibits(c);
  B.connect(c, B.addCard(c, "exhibit", B.uidOf(x1, "ex")).id, e1.card.id, "proves");
  B.connect(c, B.addCard(c, "exhibit", B.uidOf(x2, "ex")).id, e2.card.id, "proves");
  c.trialExhibits = [X.keyOf(x1), X.keyOf(x2)];
  return { c, x1, x2 };
}

test("the opening tells the story in date order, names witnesses and exhibits, and changes nothing", () => {
  const { c } = sample();
  const before = JSON.stringify(c);
  const o = S.opening(c);
  assert.strictEqual(JSON.stringify(c), before);
  assert.ok(o.text.indexOf("On 2024-01-02, the parties signed the lease.") < o.text.indexOf("On 2024-03-01, Rayburn changed the locks."), "date order, names keep their capital");
  assert.ok(o.text.includes("You will hear from Carol Diaz."));
  assert.ok(o.text.includes("You will see P-1 (The signed lease)."));
  assert.ok(o.text.includes("my name is Ann Lee, and I am the plaintiff"));
  assert.ok(o.text.includes("[What you will ask for"), "no relief yet: a slot");
  assert.ok(o.words > 50 && o.minutes > 0);
});

test("a target length trims the lists rather than inventing", () => {
  const { c } = sample();
  const full = S.opening(c), short = S.opening(c, { target: 0.5 });
  assert.ok(short.words <= 65 + 5, `${short.words} words`);
  assert.ok(short.trimmed > 0 && full.trimmed === 0);
});

test("the closing goes element by element and, with a trial log, skips exhibits not admitted", () => {
  const { c, x1, x2 } = sample();
  let k = S.closing(c);
  assert.ok(k.text.includes("First, a contract existed. P-1 shows it: The signed lease."));
  assert.ok(k.text.includes("Second, they breached it. P-2 shows it"));
  assert.ok(k.text.includes("The evidence proved every part."));
  assert.deepStrictEqual(k.skipped, []);
  P.record(c, X.keyOf(x1), "admitted");
  P.record(c, X.keyOf(x2), "excluded");
  k = S.closing(c);
  assert.ok(!k.text.includes("P-2 shows it"));
  assert.ok(k.text.includes("[No evidence in the record for this part yet"));
  assert.ok(!k.text.includes("The evidence proved every part."));
  assert.deepStrictEqual(k.skipped, [{ label: "P-2", status: "excluded" }]);
  assert.strictEqual(k.checked, true);
});

test("a defendant's speeches argue the plaintiff didn't prove the claims", () => {
  const { c } = sample();
  c.partyRole = "Defendant";
  c.counts[0].servedBy = "PLAINTIFF";
  const o = S.opening(c);
  assert.ok(o.text.includes("my name is Bob Rayburn, and I am the defendant"));
  assert.ok(o.text.includes("find that Ann Lee has not proved the claims"));
});

test("saving, reading time and the AI rewording guard", () => {
  const c = {};
  assert.ok(S.set(c, "rebuttal", { text: "x" }).error);
  const r = S.set(c, "opening", { text: "word ".repeat(260), target: 3 });
  assert.strictEqual(r.words, 260);
  assert.strictEqual(r.readingTime, "2 minutes");
  assert.strictEqual(S.state(c).opening.target, 3);
  assert.strictEqual(S.state({}).closing.text, "");
  assert.ok(S.checkRewording("You will see Exhibit 1.", "You will see Exhibit 1 and Exhibit 7.").error);
  assert.ok(S.checkRewording("Ask for [amount].", "Ask for money.").error);
  assert.strictEqual(S.checkRewording("You will see Exhibit 1.", "You'll see Exhibit 1.").speech, "You'll see Exhibit 1.");
  const m = S.messages("opening", "Draft", { target: 2 });
  assert.ok(/no argument/.test(m[0].content) && /260 words/.test(m[0].content));
});
