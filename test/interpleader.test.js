const test = require("node:test");
const assert = require("node:assert");
const I = require("../modules/interpleader");

test("holder: claimants, statutory interpleader and the complaint", () => {
  const c = {};
  assert.strictEqual(I.state(c).claimants.length, 0);
  assert.ok(!("interpleader" in c));
  assert.ok(I.addClaimant(c, { name: "" }).error);
  I.set(c, { fund: "life insurance proceeds on policy 123", amount: "$50,000" });
  I.addClaimant(c, { name: "Ann Lee", state: "ga", basis: "she is the named beneficiary", amount: "$50,000" });
  assert.ok(!I.statutory(c).ok);
  I.addClaimant(c, { name: "Bo Lee", state: "GA", basis: "the change of beneficiary was forged", amount: "$25,000" });
  assert.match(I.statutory(c).reasons.join(), /different states/);
  I.set(c, { claimants: undefined });
  c.interpleader.claimants[1].state = "FL";
  assert.ok(I.statutory(c).ok);
  const w = I.warnings(c);
  assert.ok(w.some(x => /\$75,000\.00, more than the \$50,000\.00 fund/.test(x)));
  assert.ok(w.some(x => /fits statutory interpleader \(28 U\.S\.C\. § 1335\)/.test(x)));
  assert.ok(w.some(x => /registry \(Fed\. R\. Civ\. P\. 67\)/.test(x)));
  const h = I.complaintHtml(c, { holder: "Plaintiff Acme Life" });
  assert.match(h, /under Fed\. R\. Civ\. P\. 22 and 28 U\.S\.C\. § 1335/);
  assert.match(h, /3\. Defendant Bo Lee, a citizen of FL, claims \$25,000\.00 of the Fund on the basis that the change of beneficiary was forged\./);
  assert.match(h, /is ready to deposit/);
  I.set(c, { depositedOn: "2027-02-01" });
  assert.ok(I.state(c).deposited);
  assert.ok(I.warnings(c).some(x => /discharge you/.test(x)));
  assert.match(I.depositMotionHtml(c), /deposit \$50,000\.00 into the registry/);
  assert.ok(!I.warnings(c, { law: "GA" }).some(x => /1335/.test(x)));
  assert.match(I.complaintHtml(c, { law: "GA" }), /O\.C\.G\.A\. § 9-11-22\./);
});

test("claimant: mark me, answer claims the fund", () => {
  const c = {};
  I.set(c, { role: "claimant", fund: "the $2,000 security deposit" });
  I.addClaimant(c, { name: "Landlord LLC" });
  assert.ok(I.warnings(c).some(x => /Mark which claimant is you/.test(x)));
  I.addClaimant(c, { name: "Cam Diaz", me: true, basis: "I paid the deposit and left the unit clean", amount: 200000 });
  const h = I.claimantAnswerHtml(c);
  assert.match(h, /Cam Diaz answers .* claims \$2,000\.00 of the Fund, the \$2,000 security deposit\./);
  assert.match(h, /The claims of Landlord LLC are without merit/);
});
