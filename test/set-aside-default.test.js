// Set aside a default against us (#643): detection from the answer deadline, the paths and their deadlines in
// Georgia and federal court, what's still needed, the drafts, and the deadline entry.
const test = require("node:test");
const assert = require("node:assert");
const SAD = require("../modules/set-aside-default");
const DeadlineRules = require("../modules/deadline-rules");

test("Georgia before judgment: open as of right within 15 days, then a motion under 9-11-55(b)", () => {
  const c = { partyRole: "defendant", caseInfo: { jurisdiction: "GA" } };
  SAD.set(c, { defaultOn: "2026-03-01" });
  const p = SAD.paths(c, { law: "GA", today: "2026-03-05" });
  assert.deepStrictEqual(p.map(x => x.id), ["right", "open"]);
  assert.strictEqual(p[0].due, "2026-03-15");
  assert.strictEqual(p[0].daysLeft, 10);
  assert.ok(!SAD.paths(c, { law: "GA", today: "2026-03-20" })[0].open);
  const need = SAD.missing(c, "open", { law: "GA" });
  assert.ok(need.some(t => /under oath/.test(t)) && need.some(t => /ready to proceed/.test(t)));
  SAD.set(c, { why: "I was in the hospital from February 10 to March 3 and could not file.", defense: "The debt was paid in full on January 5, as the bank statement shows.", readyForTrial: true });
  assert.deepStrictEqual(SAD.missing(c, "open", { law: "GA" }), []);
});

test("after a judgment: 9-11-60(d) in Georgia (3 years), Rule 60(b) federally (1 year)", () => {
  const c = { partyRole: "defendant", caseInfo: {} };
  SAD.set(c, { judgmentOn: "2026-04-01" });
  assert.strictEqual(SAD.paths(c, { law: "GA" })[0].due, "2029-04-01");
  const us = SAD.paths(c, { law: "US", today: "2026-04-10" });
  assert.strictEqual(us[0].id, "rule60");
  assert.strictEqual(us[0].due, "2027-04-01");
});

test("federal before judgment: good cause under 55(c)", () => {
  const c = { partyRole: "defendant", caseInfo: {} };
  SAD.set(c, { defaultOn: "2026-03-01" });
  assert.deepStrictEqual(SAD.paths(c, { law: "US" }).map(p => p.id), ["good-cause"]);
  assert.match(SAD.motionHtml(c, { law: "US" }), /Good cause therefore exists under Rule 55\(c\)/);
  assert.match(SAD.affidavitHtml(c, { law: "US", name: "Pat" }), /28 U\.S\.C\. § 1746/);
  assert.match(SAD.affidavitHtml(c, { law: "GA", name: "Pat" }), /Notary Public/);
  assert.match(SAD.motionHtml(c, { law: "GA" }), /plead instanter/);
});

test("detects a missed answer from the answer deadline", () => {
  const c = { partyRole: "defendant", caseInfo: { jurisdiction: "US", complaintServedOn: "2026-01-02" } };
  const d = SAD.detect(c, { today: "2026-06-01" });
  assert.ok(d.inDefault);
  assert.ok(d.defaultOn > d.answerDue);
  c.caseInfo.answerFiled = true;
  assert.ok(!SAD.detect(c, { today: "2026-06-01" }).inDefault);
  assert.ok(!SAD.detect({ partyRole: "plaintiff", caseInfo: { complaintServedOn: "2026-01-02" } }, { today: "2026-06-01" }).inDefault);
});

test("the soonest open deadline is on the deadline list until the motion is filed", () => {
  const c = { partyRole: "defendant", caseInfo: { jurisdiction: "GA" } };
  SAD.set(c, { defaultOn: "2026-03-01" });
  const has = () => DeadlineRules.list(c, { now: "2026-03-05" }).some(e => e.kind === "default" && e.due === "2026-03-15");
  assert.ok(has());
  SAD.set(c, { filedOn: "2026-03-06" });
  assert.ok(!has());
});
