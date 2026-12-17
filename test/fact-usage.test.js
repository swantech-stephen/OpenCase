const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../modules/fact-usage");

const mk = () => ({
  timeline: [
    { date: "Apr 6, 2026", event: "Defendant came to the door of the straw house and asked to be let in. #[Exhibit 2, Pg 1]" },
    { date: "Apr 20, 2026", event: "The house of sticks on Lot 2 cost $1,180 to build." },
    { date: "", event: "Short one." }
  ],
  drafts: [
    { id: "d1", title: "Complaint", updatedAt: "1", html: "<p>1. On Apr 6, 2026, Defendant came to the door of the straw house and asked to be let in. He was refused.</p><p>2. Unrelated paragraph about weather.</p>" },
    { id: "d2", title: "Statement of Facts", updatedAt: "1", html: "<p>The house of sticks on Lot 2 cost $1,180 to build (Ex. 4 at 1).</p>" }
  ]
});

test("finds the paragraphs that repeat each fact, tags left out", () => {
  const c = mk();
  F.ensureIds(c);
  assert.deepEqual(c.timeline.map(t => t.fid), ["f1", "f2", "f3"]);
  assert.deepEqual(F.draftsFor(c, c.timeline[0]).map(d => [d.title, d.paragraphs[0].paragraph]), [["Complaint", 1]]);
  assert.deepEqual(F.draftsFor(c, c.timeline[1]).map(d => d.title), ["Statement of Facts"]);
  assert.deepEqual(F.draftsFor(c, c.timeline[2]), []);
  assert.equal(F.index(c), F.index(c)); // cached
  // A paraphrase sharing most words still counts; an unrelated sentence doesn't
  assert.ok(F.score("Defendant came to the straw house door and asked to be let inside.", c.timeline[0].event) >= F.THRESHOLD);
  assert.ok(F.score("Unrelated paragraph about weather.", c.timeline[0].event) < F.THRESHOLD);
});

test("a corrected fact marks the draft and suggests the new sentence", () => {
  const c = mk();
  const d = c.drafts[1];
  assert.deepEqual(F.changed(c, d), []);              // first look takes the snapshot
  assert.deepEqual(Object.keys(d.factSnap), ["f2"]);
  c.timeline[1].event = "The house of sticks on Lot 2 cost $1,280 to build.";
  const ch = F.changed(c, d);
  assert.equal(ch.length, 1);
  assert.equal(ch[0].suggestion, "The house of sticks on Lot 2 cost $1,280 to build (Ex. 4 at 1).");
  const out = F.applySuggestions(d.html, ch);
  assert.equal(out.applied, 1);
  assert.match(out.html, /\$1,280/);
  d.html = out.html; F.snapshot(c, d);
  assert.deepEqual(F.changed(c, d), []);
});

test("a changed date is swapped in, and a deleted fact is listed with no suggestion", () => {
  const c = mk();
  const d = c.drafts[0];
  F.snapshot(c, d);
  c.timeline[0].date = "Apr 7, 2026";
  const ch = F.changed(c, d);
  assert.match(ch[0].suggestion, /^On Apr 7, 2026, Defendant came/);
  c.timeline.splice(0, 1);
  const gone = F.changed(c, d);
  assert.equal(gone[0].after, null);
  assert.equal(gone[0].suggestion, null);
});
