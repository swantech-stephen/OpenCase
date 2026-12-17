const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/magistrate-objections");
const DeadlineRules = require("../modules/deadline-rules");

test("deadlines: 14 days, plus 3 by mail, rolled off weekends; on Deadlines", () => {
  const c = { caseInfo: { jurisdiction: "US" } };
  assert.strictEqual(M.state(c).findings.length, 0);
  assert.ok(!("magistrateRR" in c));
  M.set(c, { servedOn: "2027-03-01", method: "electronic" }); // Mon + 14 = Mon 3/15
  assert.strictEqual(M.objectionsDue(c), "2027-03-15");
  M.set(c, { method: "mail" }); // + 17 = Thu 3/18
  assert.strictEqual(M.objectionsDue(c), "2027-03-18");
  M.set(c, { servedOn: "2027-03-03" }); // + 17 = Sat 3/20 → Mon 3/22
  assert.strictEqual(M.objectionsDue(c), "2027-03-22");
  assert.strictEqual(DeadlineRules.list(c, { now: "2027-03-04" }).find(e => e.id === "rr-objections").due, "2027-03-22");
  M.set(c, { theirObjectionsServedOn: "2027-03-22", method: "electronic" });
  assert.strictEqual(DeadlineRules.list(c, { now: "2027-03-23" }).find(e => e.id === "rr-response").due, "2027-04-05");
  c.caseInfo.jurisdiction = "GA";
  assert.ok(!DeadlineRules.list(c, { now: "2027-03-04" }).some(e => /^rr-/.test(e.id)));
});

test("specific objections, warnings and the draft", () => {
  const c = {};
  M.set(c, { title: "Defendant's motion to dismiss", servedOn: "2027-03-01", recommends: "dismiss" });
  let w = M.warnings(c, { today: "2027-03-02" });
  assert.ok(w.some(x => /File objections by 2027-03-15/.test(x)));
  assert.ok(w.some(x => /general objection to the whole report counts as no objection/.test(x)));
  assert.ok(M.addFinding(c, { text: "" }).error);
  M.addFinding(c, { text: "Plaintiff did not exhaust administrative remedies." });
  M.addFinding(c, { text: "The court has jurisdiction", object: false });
  assert.ok(M.warnings(c).some(x => /1 objection has no reason/.test(x)));
  M.updateFinding(c, 0, { why: "The EEOC issued a right-to-sue letter on May 1.", cites: "Ex. 4 at 2" });
  const h = M.objectionsHtml(c, { party: "Plaintiff" });
  assert.match(h, /Report and Recommendation on Defendant&#39;s motion to dismiss, served March 1, 2027/);
  assert.match(h, /Objection 1<\/strong>.*The Report finds that Plaintiff did not exhaust administrative remedies\. The EEOC issued a right-to-sue letter on May 1\. See Ex\. 4 at 2\./s);
  assert.doesNotMatch(h, /Objection 2/);
  assert.match(h, /to the extent stated and to deny the motion/);
  assert.ok(M.warnings(c, { today: "2027-04-01" }).some(x => /has passed/.test(x)));
});
