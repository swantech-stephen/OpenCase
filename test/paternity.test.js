const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/paternity");
const DeadlineRules = require("../modules/deadline-rules");

test("record, steps and validation", () => {
  const c = {};
  assert.ok(P.set(c, { childBorn: "1/2/2025" }).error);
  assert.ok(P.set(c, { married: "unsure" }).error);
  assert.ok(P.set(c, { testResult: "maybe" }).error);
  P.set(c, { role: "mother", child: "Kai", childBorn: "2025-01-02", otherParent: "Sam", married: "no", acknowledged: "no" });
  assert.ok(P.steps(c).some(s => s.id === "petition") && !P.steps(c).some(s => s.id === "response"));
  P.set(c, { role: "alleged" });
  assert.ok(P.steps(c).some(s => s.id === "response") && !P.steps(c).some(s => s.id === "petition"));
  assert.ok(P.check(c, "nope").error);
  P.check(c, "test");
  assert.strictEqual(P.steps(c).find(s => s.id === "test").done, true);
  P.check(c, "test", false);
  assert.deepStrictEqual(P.read(c).done, {});
});

test("dates and warnings", () => {
  const c = { caseInfo: { jurisdiction: "TX" }, paternity: { role: "alleged", servedOn: "2026-03-02", acknowledged: "yes", acknowledgedOn: "2026-01-10", married: "yes" } };
  assert.deepStrictEqual(P.dates(c), { responseDue: "2026-03-23", rescindBy: "2026-03-11" });
  const w = P.warnings(c, { today: "2026-03-05" }).join("\n");
  assert.match(w, /presume her husband/);
  assert.match(w, /The 60 days to rescind end 2026-03-11/);
  assert.match(w, /Response due 2026-03-23/);
  assert.match(w, /Tex\. Fam\. Code/);
  assert.match(w, /Information, not legal advice\./);
  assert.match(P.warnings(c, { today: "2026-04-01" }).join("\n"), /response was due 2026-03-23/);
  assert.match(P.warnings({ caseInfo: { jurisdiction: "GA" }, paternity: { role: "father" } }).join("\n"), /petition to legitimate/);
  assert.match(P.warnings({ paternity: { testResult: "excluded" } }).join("\n"), /dismiss/);
  assert.strictEqual(P.state({ caseInfo: { jurisdiction: "ZZ" } }), null);
});

test("drafts and deadlines", () => {
  const c = { caseInfo: { jurisdiction: "FL" }, paternity: { role: "mother", child: "Kai <K>", childBorn: "2025-01-02", otherParent: "Sam", acknowledged: "yes", acknowledgedOn: "2026-05-01", testOn: "2026-05-20", hearingOn: "2026-06-10", agencyCase: "A-1" } };
  assert.match(P.petitionHtml(c, { name: "Pat" }), /Kai &lt;K&gt;[\s\S]*Yes, on May 1, 2026[\s\S]*A-1/);
  assert.match(P.testRequestHtml(c, { name: "Pat" }), /whether Sam is the child's biological father/);
  assert.match(P.agencyHtml(c, { name: "Pat", today: "2026-05-02" }), /May 2, 2026[\s\S]*born January 2, 2025/);
  const ids = DeadlineRules.list(c, { now: "2026-05-02" }).map(d => d.id);
  assert.ok(["ptn-rescind", "ptn-test", "ptn-hearing"].every(i => ids.includes(i)));
  P.set(c, { testResult: "match" });
  assert.ok(!P.deadlineEntries(c, { today: "2026-05-02" }).some(d => d.id === "ptn-test"));
});
