const test = require("node:test");
const assert = require("node:assert");
const SC = require("../modules/small-claims");
const Damages = require("../modules/damages");
const GuidedStart = require("../modules/guided-start");

const make = () => ({ caseInfo: { plaintiff: "Jane Doe", defendant: "Acme LLC", jurisdiction: "GA" },
  timeline: [{ date: "2026-03-01", event: "Acme took a $900 deposit #[Exhibit 1]" }, { date: "2026-02-01", event: "Signed the contract" },
    { date: "", event: "Long story in my own words", kind: "testimony" }] });

test("limit check: GA table, over, entered limit wins, unknown state", () => {
  const c = make();
  SC.set(c, { on: true });
  assert.equal(SC.checkAmount(c, 900).ok, true);
  const over = SC.checkAmount(c, 20000);
  assert.equal(over.ok, false);
  assert.equal(over.over, 5000);
  assert.match(over.message, /Check the amount/);
  SC.set(c, { limit: 25000 });
  assert.equal(SC.checkAmount(c, 20000).ok, true);
  SC.set(c, { state: "CA", limit: 0, business: true });
  assert.equal(SC.limitFor(SC.state(c)).limit, 6250);
  SC.set(c, { state: "ZZ" });
  assert.equal(SC.checkAmount(c, 10).ok, null);
});

test("statement of claim: facts in date order, testimony left out, damages in dollars", () => {
  const c = make();
  Damages.addLine(c, { category: "Other", description: "Deposit not returned", amount: "$900.00" });
  const s = SC.statementOfClaim(c, { damages: Damages });
  assert.equal(s.amount, 900);
  assert.equal(s.facts, 2);
  assert.match(s.text, /Jane Doe claims that Acme LLC owes \$900\.00\./);
  assert.ok(s.text.indexOf("Signed the contract") < s.text.indexOf("took a $900"));
  assert.match(s.text, /\(Exhibit 1\)/);
  assert.doesNotMatch(s.text, /Long story/);
  assert.match(s.text, /Deposit not returned: \$900\.00/);
});

test("hearing kit and guided start", () => {
  const c = make();
  const kit = SC.hearingKit(c, { exhibits: [{ id: "Exhibit 1", name: "Receipt" }], people: [{ name: "Sam", role: "Witness" }, { name: "Al", role: "Counsel" }] });
  assert.deepEqual(kit.exhibits[0], { order: 1, id: "Exhibit 1", name: "Receipt", copies: 3 });
  assert.equal(kit.witnesses.length, 1);
  assert.match(kit.noShow, /default judgment/);
  const g = { caseInfo: {} };
  assert.ok(GuidedStart.apply(g, { smallClaims: true }).includes("smallClaims"));
  assert.equal(g.caseInfo.smallClaims.on, true);
  assert.deepEqual(GuidedStart.apply(g, { smallClaims: false }), []);
});
