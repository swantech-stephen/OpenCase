const test = require("node:test");
const assert = require("node:assert");
const J = require("../modules/jury-demand");
const DeadlineRules = require("../modules/deadline-rules");

const base = () => ({ caseInfo: { jurisdiction: "US" }, counts: [
  { title: "Breach of contract", description: "Defendant owes $4,000 in damages." },
  { title: "Injunction", description: "Plaintiff asks the court to restrain Defendant from entering the lot." },
  { title: "Trespass", description: "Plaintiff seeks damages and an injunction." },
  { title: "Count four", description: "Defendant acted wrongly." }
] });

test("counts: money to a jury, equity to the judge, both, unclear", () => {
  assert.deepStrictEqual(J.countTrial(base()).map(c => c.trial), ["jury", "judge", "both", "unclear"]);
});

test("the deadline is 14 days after the last pleading, 17 if mailed, and leaves the list once demanded", () => {
  const c = base();
  J.set(c, { lastPleadingOn: "2026-06-01", lastPleading: "Answer" });
  assert.strictEqual(J.dueOn(c), "2026-06-15");
  J.set(c, { byMail: true });
  assert.strictEqual(J.dueOn(c), "2026-06-18");
  assert.strictEqual(J.dueOn(c, "GA"), "", "Georgia needs no written demand");
  assert.ok(DeadlineRules.list(c, { now: new Date("2026-06-02T12:00:00Z") }).some(d => d.id === "jury-demand" && d.due === "2026-06-18"));
  J.set(c, { filedOn: "2026-06-05" });
  assert.strictEqual(J.onRecord(c)[0].where, "separate");
  assert.strictEqual(J.deadlineEntries(c, { today: "2026-06-02" }).length, 0);
});

test("a demand in the complaint counts as on record", () => {
  const c = { ...base(), documents: [{ tags: ["Complaint"], pages: [{ rawText: "COMPLAINT\n...\nPlaintiff demands a trial by jury on all issues." }] }] };
  assert.strictEqual(J.onRecord(c)[0].where, "complaint");
});

test("past the deadline: waived, ask under Rule 39(b); the papers", () => {
  const c = base();
  J.set(c, { lastPleadingOn: "2026-01-01", lastPleading: "Answer" });
  assert.ok(J.missing(c, { today: "2026-03-01" }).some(m => /39\(b\)/.test(m)));
  assert.deepStrictEqual(J.missing(c, { allowsJury: false }), ["This court doesn't hold jury trials."]);
  const d = J.demandHtml(c, { role: "Plaintiff" });
  assert.match(d, /38\(b\)/);
  assert.match(d, /Breach of contract; Trespass; Count four/);
  assert.ok(!/Injunction;/.test(d));
  const m = J.motionHtml(c, { reason: "I didn't know." });
  assert.match(m, /39\(b\)/);
  assert.match(m, /due by 2026-01-15/);
  assert.match(m, /I didn&#39;t know\./);
});

test("other states: the user enters their rule's days", () => {
  const c = { ...base(), caseInfo: { jurisdiction: "FL" } };
  J.set(c, { lastPleadingOn: "2026-06-01" });
  assert.strictEqual(J.dueOn(c, "FL"), "");
  assert.ok(J.missing(c, { law: "FL", today: "2026-06-02" }).some(m => /number of days/.test(m)));
  J.set(c, { days: 10 });
  assert.strictEqual(J.dueOn(c, "FL"), "2026-06-11");
});
