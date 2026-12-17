const test = require("node:test");
const assert = require("node:assert");
const OtherClaims = require("../modules/other-claims");
const DeadlineRules = require("../modules/deadline-rules");

test("third-party: wrong basis, already a party, leave after the window, deadline", () => {
  const c = { caseInfo: { jurisdiction: "US" } };
  assert.ok(OtherClaims.add(c, { kind: "third-party", against: "", basis: "indemnity" }).error);
  const { item } = OtherClaims.add(c, { kind: "third-party", against: "Beta Supply", basis: "solely-them" });
  let w = OtherClaims.warnings(c, item, { parties: ["Acme"], today: "2027-01-01" });
  assert.ok(w.some(x => /defense to raise in the answer/.test(x)));
  assert.ok(w.some(x => /Enter when the answer was served/.test(x)));
  OtherClaims.update(c, item.id, { basis: "warranty", facts: "Beta sold the pump." });
  OtherClaims.setAnswerServed(c, "2027-01-01");
  assert.strictEqual(OtherClaims.noLeaveBy(c), "2027-01-15");
  w = OtherClaims.warnings(c, item, { today: "2027-01-20" });
  assert.ok(w.some(x => /closed on 2027-01-15\. File a motion for leave/.test(x)));
  assert.ok(OtherClaims.warnings(c, { ...item, against: "Acme" }, { parties: ["Acme"] }).some(x => /already a party/.test(x)));
  const e = DeadlineRules.list(c, { now: "2027-01-02" }).find(x => x.id === "third-party-no-leave");
  assert.strictEqual(e.due, "2027-01-15");
  assert.match(e.title, /Beta Supply/);
  OtherClaims.update(c, item.id, { filedOn: "2027-01-10" });
  assert.ok(!DeadlineRules.list(c, { now: "2027-01-02" }).some(x => x.id === "third-party-no-leave"));
  c.caseInfo.jurisdiction = "GA";
  assert.strictEqual(OtherClaims.noLeaveBy(c, { law: "GA" }), "2027-01-11");
});

test("cross-claim warnings and the pleadings", () => {
  const c = {};
  const { item } = OtherClaims.add(c, { kind: "cross-claim", against: "Gamma LLC", basis: "contribution", facts: "Gamma ran the site." });
  assert.ok(OtherClaims.warnings(c, item, { parties: ["Acme", "Gamma LLC"] }).every(x => !/isn't listed as a party/.test(x)));
  assert.ok(OtherClaims.warnings(c, item, { parties: ["Acme"] }).some(x => /isn't listed as a party/.test(x)));
  const h = OtherClaims.pleadingHtml(c, item, { law: "GA", us: "Defendant Acme" });
  assert.match(h, /as Cross-Claimant, asserts this cross-claim against Gamma LLC, Cross-Defendant, under O\.C\.G\.A\. § 9-11-13\(g\)/);
  assert.match(h, /is liable to Defendant Acme for its share/);
  const t = OtherClaims.add(c, { kind: "third-party", against: "Beta", basis: "indemnity" }).item;
  assert.match(OtherClaims.leaveMotionHtml(c, t), /leave to file the attached third-party complaint against Beta under Fed\. R\. Civ\. P\. 14\(a\)\(1\)/);
});
