const test = require("node:test");
const assert = require("node:assert");
const EnforceSettlement = require("../modules/enforce-settlement");

test("warnings: oral, plain dismissal, premature, no demand", () => {
  const c = {};
  EnforceSettlement.set(c, { how: "oral", dismissed: "plain", dueOn: "2027-01-10" });
  const w = EnforceSettlement.warnings(c, { today: "2027-01-01" });
  for (const re of [/spoken agreement/, /Kokkonen/, /premature/, /written demand/, /Write out the terms/, /amount agreed/]) assert.ok(w.some(x => re.test(x)), re);
  EnforceSettlement.set(c, { how: "signed", dismissed: "retained", dueOn: "2026-12-01", demandSentOn: "2026-12-05", terms: "x", breach: "y", amount: "$5,000", paid: 100000 });
  assert.deepStrictEqual(EnforceSettlement.warnings(c, { today: "2027-01-01" }), []);
  assert.strictEqual(EnforceSettlement.unpaid(c.enforceSettlement), 400000);
});

test("from the settlement agreement, the demand and the motion", () => {
  const c = { settlement: { agreement: { payer: "Acme", amount: 500000, payBy: "2026-12-01", prejudice: "with" } } };
  EnforceSettlement.fromAgreement(c);
  assert.match(c.enforceSettlement.terms, /Acme pays \$5,000\.00 by December 1, 2026; the case is dismissed with prejudice/);
  EnforceSettlement.set(c, { paid: "$1,000", breach: "Acme paid only part.", demandSentOn: "2026-12-10", agreedOn: "2026-11-01" });
  const m = EnforceSettlement.motionHtml(c, { movant: "Plaintiff" });
  assert.match(m, /\$4,000\.00 remains due since December 1, 2026/);
  assert.match(m, /enter judgment against the breaching party for \$4,000\.00/);
  assert.match(m, /written demand on December 10, 2026/);
  assert.match(EnforceSettlement.demandHtml(c, { to: "Acme", today: "2026-12-10" }), /\$4,000\.00 remains unpaid/);
});
