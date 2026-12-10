const test = require("node:test");
const assert = require("node:assert");
const TC = require("../modules/time-costs");
const Damages = require("../modules/damages");

test("time at the case rate or its own, costs by category, totals and CSV", () => {
  const c = { timeCosts: { rate: 25000 } };
  assert.ok(TC.add(c, { kind: "time", hours: 0 }).error);
  TC.add(c, { kind: "time", date: "2026-03-02", who: "SW", hours: 1.5, description: "Draft complaint" });
  TC.add(c, { kind: "time", date: "2026-03-01", who: "SW", hours: 0.25, rate: "$300", description: "Call" });
  TC.add(c, { kind: "cost", date: "2026-03-03", amount: "$211.00", category: "Filing fees", description: "Complaint filing fee" });
  TC.add(c, { kind: "cost", date: "2026-03-04", amount: "50", category: "Nonsense", description: "Sheriff" });
  const t = TC.totals(c);
  assert.strictEqual(t.hours, 1.8);                       // 0.25 rounds to 0.3
  assert.strictEqual(t.fees, 1.5 * 25000 + 0.3 * 30000);  // 37,500 + 9,000 cents
  assert.strictEqual(t.costs, 26100);
  assert.deepStrictEqual(t.costsByCategory.map(x => x.category), ["Filing fees", "Other"]);
  assert.strictEqual(TC.list(c)[0].description, "Call");
  const csv = TC.csv(c);
  assert.match(csv, /"Total costs","","","","261.00"/);
  assert.match(csv, /"261.00"/);
  assert.match(TC.scheduleHtml(c), /Total fees[\s\S]*Total costs/);
  assert.doesNotMatch(TC.scheduleHtml(c, { include: "costs" }), /Attorney time/);
});

test("costs go into the damages table as one line that follows the total", () => {
  const c = {};
  TC.add(c, { kind: "cost", amount: "100", category: "Filing fees" });
  TC.syncDamages(c);
  TC.add(c, { kind: "cost", amount: "50", category: "Copies and printing" });
  TC.syncDamages(c);
  const lines = Damages.kept(c).filter(l => l.fromCosts);
  assert.strictEqual(lines.length, 1);
  assert.strictEqual(lines[0].amount, 15000);
  TC.state(c).entries = [];
  TC.syncDamages(c);
  assert.strictEqual(Damages.kept(c).length, 0);
});
