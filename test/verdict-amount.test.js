const test = require("node:test");
const assert = require("node:assert");
const V = require("../modules/verdict-amount");

test("plaintiff: additur in Georgia, not in federal court", () => {
  const c = { partyRole: "Plaintiff", damages: { lines: [{ id: "d1", category: "Medical expenses", amount: 500000, cite: "Exhibit 3, Pg 1" }] } };
  assert.equal(V.importDamages(c).added, 1);
  assert.equal(V.importDamages(c).added, 0, "no duplicates");
  V.setLine(c, "V1", { awarded: "$2,500" });
  V.addLine(c, { label: "Pain and suffering", awarded: "10,000" });
  V.set(c, { judgmentOn: "2099-04-01" });
  const ga = V.analyze(c, { law: "GA" });
  assert.deepEqual([ga.kind, ga.awarded, ga.target, ga.available], ["additur", 1250000, 1500000, true]);
  assert.deepEqual(ga.unproved, ["V2"]);
  const us = V.analyze(c, { law: "US" });
  assert.equal(us.available, false);
  assert.match(us.why, /Dimick/);
  assert.equal(V.deadline(c, { law: "GA" }).due, "2099-05-01");
  assert.match(V.motionHtml(c, { law: "GA", party: "Plaintiff" }), /O\.C\.G\.A\. § 51-12-12.*\$15,000\.00/s);
  assert.match(V.warnings(c, { law: "GA", today: "2099-04-02" }).join(" "), /File by 2099-05-01/);
});

test("defendant: remittitur, the Georgia punitive cap, and the new trial ground", () => {
  const c = { partyRole: "Defendant" };
  assert.ok(V.addLine(c, { label: "" }).error);
  V.addLine(c, { label: "Repair", awarded: "9000", proved: "4000", cites: "Exhibit 2" });
  V.set(c, { punitive: "300000" });
  const a = V.analyze(c, { law: "GA" });
  assert.deepEqual([a.kind, a.capped, a.target], ["remittitur", 5000000, 25400000]);
  V.set(c, { punitiveUncapped: true });
  assert.equal(V.analyze(c, { law: "GA" }).capped, 0);
  const r = V.sendToNewTrial(c, { law: "GA" });
  assert.equal(r.added, 1);
  assert.equal(V.sendToNewTrial(c, { law: "GA" }).added, 0, "not added twice");
  assert.match(c.reconsideration.motions[0].grounds[0].text, /remittitur to \$304,000\.00/);
  assert.ok(V.sendToNewTrial({ partyRole: "Defendant" }).error);
});
