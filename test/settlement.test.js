const test = require("node:test");
const assert = require("node:assert");
const Settlement = require("../modules/settlement");
const { DEMO_CASES } = require("../modules/demo-cases");
const clone = o => JSON.parse(JSON.stringify(o));

test("offers log: order, latest from each side and the gap", () => {
  const c = {};
  Settlement.addOffer(c, { date: "2026-05-01", from: "us", amount: "$50,000" });
  Settlement.addOffer(c, { date: "2026-05-10", from: "them", amount: "10000" });
  const late = Settlement.addOffer(c, { date: "2026-06-01", from: "us", amount: "40,000.00" });
  assert.deepStrictEqual(Settlement.offers(c).map(o => o.amount), [5000000, 1000000, 4000000]);
  const s = Settlement.standing(c);
  assert.strictEqual(s.ours.amount, 4000000);
  assert.strictEqual(s.theirs.amount, 1000000);
  assert.strictEqual(s.gap, 3000000);
  Settlement.removeOffer(c, late.id);
  assert.strictEqual(Settlement.standing(c).ours.amount, 5000000);
});

test("facts skip denied ones and drop citation tags; liability splits strengths and weaknesses", () => {
  const c = clone(DEMO_CASES.pigs.data);
  const f = Settlement.facts(c);
  assert.ok(f.length > 0);
  assert.ok(f.every(x => x.status !== "Denied" && !/#\[/.test(x.text)));
  const l = Settlement.liability(c);
  assert.strictEqual(l.length, (c.counts || []).filter(Boolean).length);
  l.forEach(claim => {
    claim.weaknesses.forEach(w => assert.ok(w.advice));
    claim.strengths.forEach(s => assert.ok(["admitted", "supported"].includes(s.status)));
  });
});
