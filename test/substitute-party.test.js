const test = require("node:test");
const assert = require("node:assert");
const SubstituteParty = require("../modules/substitute-party");

test("federal 90-day clock from service of the statement of death", () => {
  const c = {};
  assert.ok(SubstituteParty.add(c, {}).error);
  const { event } = SubstituteParty.add(c, { kind: "death", party: "John Roe", side: "defendant", date: "2026-01-10" });
  let w = SubstituteParty.warnings(c, { law: "US", today: "2026-02-01" });
  assert.ok(w.some(x => /No statement noting John Roe's death/.test(x)));
  SubstituteParty.edit(c, event.id, { suggestionServedOn: "2026-02-01", representative: "Mary Roe", capacity: "Executor" });
  assert.strictEqual(SubstituteParty.dueOn(SubstituteParty.state(c).events[0], { law: "US" }), "2026-05-02");
  assert.deepStrictEqual(SubstituteParty.deadlineEntries(c, { law: "US", today: "2026-03-01" }).map(e => e.due), ["2026-05-02"]);
  w = SubstituteParty.warnings(c, { law: "US", today: "2026-05-10" });
  assert.ok(w.some(x => /ended on May 2, 2026/.test(x) && /excusable neglect/.test(x)));
  SubstituteParty.edit(c, event.id, { movedOn: "2026-04-01" });
  assert.deepStrictEqual(SubstituteParty.deadlineEntries(c, { law: "US", today: "2026-03-01" }), []);
});

test("Georgia: no fixed day count, the survival statute; minors need a next friend", () => {
  const c = {};
  SubstituteParty.add(c, { kind: "death", party: "Pat Doe", suggestionServedOn: "2026-02-01", representative: "Sam Doe" });
  assert.strictEqual(SubstituteParty.dueOn(SubstituteParty.state(c).events[0], { law: "GA" }), "");
  assert.ok(SubstituteParty.warnings(c, { law: "GA" }).some(x => /9-2-41/.test(x)));
  const m = {};
  SubstituteParty.add(m, { kind: "minor", party: "A.B." });
  assert.ok(SubstituteParty.warnings(m, { law: "GA" }).some(x => /9-11-17\(c\)/.test(x)));
});

test("the statement of death and the motions", () => {
  const ev = { kind: "death", party: "John Roe", side: "defendant", date: "2026-01-10", suggestionServedOn: "2026-02-01", representative: "Mary Roe", capacity: "executor", appointedBy: "the Probate Court of Cobb County" };
  assert.match(SubstituteParty.suggestionHtml(ev, { law: "US" }), /death of John Roe, a defendant.*January 10, 2026/s);
  const m = SubstituteParty.motionHtml(ev, { law: "US", role: "Plaintiff" });
  assert.match(m, /P\. 25\(a\)\(1\)/);
  assert.match(m, /within 90 days/);
  assert.match(m, /Probate Court of Cobb County/);
  const nf = SubstituteParty.motionHtml({ kind: "minor", party: "A.B.", representative: "C.B.", capacity: "next friend" }, { law: "GA" });
  assert.match(nf, /appointment of C\.B\. as next friend of A\.B\./);
});

test("the 90-day date shows on Deadlines", () => {
  const DeadlineRules = require("../modules/deadline-rules");
  const c = { caseInfo: { jurisdiction: "US" }, substitution: { events: [{ id: "s1", kind: "death", party: "John Roe", suggestionServedOn: "2026-02-01" }] } };
  const list = DeadlineRules.list(c, { now: "2026-03-01" });
  assert.ok(list.some(e => e.kind === "substitution" && e.due === "2026-05-02"));
});
