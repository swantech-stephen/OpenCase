const test = require("node:test");
const assert = require("node:assert");
const Intervene = require("../modules/intervene");

test("warnings: missing elements, the pleading, and timeliness", () => {
  const c = {};
  let w = Intervene.warnings(c, { law: "US" });
  for (const re of [/Name who/, /interest at stake/, /harm that interest/, /presume/, /common with|shares with/, /24\(c\)/]) assert.ok(w.some(x => re.test(x)), re);
  Intervene.set(c, { kind: "permission", movant: "Acme Lenders", common: "Who holds the first lien.", pleading: "Complaint in intervention", learnedOn: "2026-01-01", stage: "After judgment" });
  w = Intervene.warnings(c, { law: "US", today: "2026-07-01" });
  assert.ok(!w.some(x => /interest at stake/.test(x)));
  assert.ok(w.some(x => /181 days/.test(x)));
  assert.ok(w.some(x => /rarely allowed/.test(x)));
});

test("the motion", () => {
  const c = {};
  Intervene.set(c, { movant: "Acme Lenders", interest: "Acme holds a recorded deed to secure debt on the property.", impairment: "A judgment quieting title would wipe out the lien.",
    inadequacy: "Neither party has any reason to protect the lender.", common: "Who holds title.", pleading: "Answer in intervention\nAcme answers...", stage: "Discovery" });
  const m = Intervene.motionHtml(c, { law: "GA" });
  assert.match(m, /9-11-24\(a\) or, in the alternative, O\.C\.G\.A\. § 9-11-24\(b\)/);
  assert.match(m, /Interest\.<\/strong> Acme holds/);
  assert.match(m, /attached: Answer in intervention\./);
  Intervene.set(c, { kind: "permission" });
  assert.doesNotMatch(Intervene.motionHtml(c), /Inadequate representation/);
});
