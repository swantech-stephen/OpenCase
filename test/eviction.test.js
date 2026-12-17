const test = require("node:test");
const assert = require("node:assert");
const Eviction = require("../modules/eviction");
const DeadlineRules = require("../modules/deadline-rules");

test("reading doesn't add the record; set keeps defenses and money", () => {
  const c = {};
  assert.deepStrictEqual(Eviction.state(c).defenses, []);
  assert.ok(!("eviction" in c));
  Eviction.set(c, { rentClaimed: "$1,250.50", addDefense: "repairs" });
  Eviction.set(c, { addDefense: "repairs" });
  Eviction.set(c, { addDefense: "nope", defenses: undefined });
  assert.strictEqual(c.eviction.rentClaimed, 125050);
  assert.deepStrictEqual(c.eviction.defenses, ["repairs"]);
  Eviction.set(c, { removeDefense: "repairs" });
  assert.deepStrictEqual(c.eviction.defenses, []);
});

test("Georgia: 7-day answer rolled off the weekend, tender, appeal, and Deadlines", () => {
  const c = { caseInfo: { jurisdiction: "GA" } };
  Eviction.set(c, { servedOn: "2027-03-05" }); // Friday; +7 = Friday 3/12
  assert.strictEqual(Eviction.answerDue(c, { law: "GA" }), "2027-03-12");
  Eviction.set(c, { servedOn: "2027-03-06" }); // Saturday; +7 = Saturday 3/13 → Monday 3/15
  assert.strictEqual(Eviction.answerDue(c, { law: "GA" }), "2027-03-15");
  let w = Eviction.warnings(c, { law: "GA", today: "2027-03-08" });
  assert.ok(w.some(x => /Answer by 2027-03-15 \(O\.C\.G\.A\. § 44-7-51\)/.test(x)));
  assert.ok(w.some(x => /44-7-52/.test(x)));
  assert.ok(Eviction.warnings(c, { law: "GA", today: "2027-03-20" }).some(x => /has passed/.test(x)));
  let list = DeadlineRules.list(c, { now: "2027-03-08" });
  assert.strictEqual(list.find(e => e.id === "eviction-answer").due, "2027-03-15");
  Eviction.set(c, { answeredOn: "2027-03-10", judgmentOn: "2027-04-01", judgmentFor: "landlord" });
  list = DeadlineRules.list(c, { now: "2027-04-01" });
  assert.ok(list.find(e => e.id === "eviction-answer").done);
  assert.strictEqual(list.find(e => e.id === "eviction-appeal").due, "2027-04-08");
  assert.ok(Eviction.warnings(c, { law: "GA", today: "2027-04-02" }).some(x => /pay rent into the court/.test(x)));
});

test("elsewhere: no invented deadlines, a check-your-state warning; the answer lists defenses", () => {
  const c = { caseInfo: { jurisdiction: "US" } };
  Eviction.set(c, { servedOn: "2027-03-05", defenses: ["paid", "retaliation", "other"], otherDefense: "The lease was never signed", rentClaimed: 90000, facts: "Paid March by money order." });
  assert.strictEqual(Eviction.answerDue(c, { law: "US" }), "");
  assert.ok(!DeadlineRules.list(c, { now: "2027-03-06" }).some(e => /^eviction-/.test(e.id)));
  assert.ok(Eviction.warnings(c, { law: "US" }).some(x => /your state's law/.test(x)));
  const h = Eviction.answerHtml(c, { law: "GA", tenant: "Defendant Lee" });
  assert.match(h, /under O\.C\.G\.A\. § 44-7-51/);
  assert.match(h, /\$900\.00 claimed/);
  assert.match(h, /1\. The rent claimed has been paid/);
  assert.match(h, /3\. The lease was never signed\./);
  assert.match(h, /Facts\. Paid March by money order\./);
});
