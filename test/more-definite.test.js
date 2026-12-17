const test = require("node:test");
const assert = require("node:assert");
const MoreDefinite = require("../modules/more-definite");
const DeadlineRules = require("../modules/deadline-rules");

test("paragraphs, warnings and the motion", () => {
  const c = {};
  assert.ok(MoreDefinite.addParagraph(c, { para: "", problem: "who" }).error);
  assert.ok(MoreDefinite.addParagraph(c, { para: "12", problem: "other" }).error);
  let w = MoreDefinite.warnings(c, { answerDue: "2027-01-05", today: "2027-01-01" });
  assert.ok(w.some(x => /List the paragraphs/.test(x)));
  assert.ok(w.some(x => /pauses that deadline \(Fed\. R\. Civ\. P\. 12\(a\)\(4\)\)/.test(x)));
  assert.ok(MoreDefinite.warnings(c, { answerDue: "2026-12-01", today: "2027-01-01" }).some(x => /has passed/.test(x)));
  MoreDefinite.addParagraph(c, { para: "¶ 12", problem: "who", detail: "it says only \"Defendants\"" });
  MoreDefinite.addParagraph(c, { para: "30", problem: "lumped" });
  w = MoreDefinite.warnings(c);
  assert.ok(w.some(x => /shotgun pleading/.test(x)));
  const m = MoreDefinite.motionHtml(c, { movant: "Defendant Acme", opposing: "Plaintiff" });
  assert.match(m, /Fed\. R\. Civ\. P\. 12\(e\)/);
  assert.match(m, /1\. Paragraph 12 does not identify which defendant .*; it says only &quot;Defendants&quot;\./);
  assert.match(m, /2\. Paragraph 30 incorporates every preceding paragraph/);
});

test("the answer deadline after the ruling shows on Deadlines", () => {
  const c = { caseInfo: { jurisdiction: "US" } };
  MoreDefinite.set(c, { filedOn: "2027-01-02", ruling: "denied", ruledOn: "2027-02-01" });
  const e = DeadlineRules.list(c, { now: "2027-02-02" }).find(x => x.id === "more-definite-answer");
  assert.strictEqual(e.due, "2027-02-15");
  MoreDefinite.set(c, { ruling: "granted", statementServedOn: "2027-03-01" });
  assert.strictEqual(DeadlineRules.list(c, { now: "2027-02-02" }).find(x => x.id === "more-definite-answer").due, "2027-03-15");
  c.caseInfo.jurisdiction = "GA";
  assert.ok(!DeadlineRules.list(c, { now: "2027-02-02" }).some(x => x.id === "more-definite-answer"));
  assert.ok(MoreDefinite.warnings(c, { law: "GA" }).some(x => /Check O\.C\.G\.A\. § 9-11-12\(a\)/.test(x)));
});
