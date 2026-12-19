const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/proof-packet");

const c = () => ({
  payments: { lines: [{ id: "L1", date: "2026-02-01", description: "Deposit Valley Grain Co", amount: 410000, kind: "deposit" }, { id: "L2", date: "2026-01-10", description: "Fuel", amount: 9000, kind: "payment" }] },
  journal: [{ id: "J1", at: "2026-01-20T09:00", text: "Called Valley Grain about the short weight", who: ["Pat"] }],
  testify: [{ id: "T1", createdAt: "2026-01-25T10:00:00Z", text: "Scale ticket shows 980 bu, they paid for 900" }, { id: "T2", createdAt: "2026-01-26", text: "Valley Grain old", archived: true }],
  farmMarketing: { contracts: [{ id: "MC1", buyer: "Valley Grain Co", commodity: "corn", quantity: 1000, unit: "bu" }], settlements: [{ id: "MS1", contractId: "MC1", on: "2026-01-30", gross: 450000, discounts: 40000 }] },
  equipment: [{ id: "E1", name: "Grain cart", log: [{ id: "g1", date: "2026-01-05", what: "repair", text: "scale recalibrated", cost: 15000 }] }]
});

test("finds records by words across areas, in date order", () => {
  const rows = P.find(c(), { query: "valley grain" });
  assert.deepStrictEqual(rows.map(r => r.key), ["journal:J1", "settlement:MS1", "money:L1", "sale:MC1"]);
  assert.ok(rows.some(r => r.key === "settlement:MS1"));
  assert.ok(!rows.some(r => r.key === "testify:T2"), "archived notes are left out");
  assert.strictEqual(rows[0].key, "journal:J1");
  assert.strictEqual(rows[rows.length - 1].key, "sale:MC1", "undated records go last");
});

test("comma phrases are OR, dates filter, kinds filter", () => {
  const keys = P.find(c(), { query: "valley grain, scale" }).map(r => r.key);
  assert.ok(keys.includes("testify:T1") && keys.includes("equipment:g1") && keys.includes("money:L1"));
  const ranged = P.find(c(), { query: "valley grain, scale", from: "2026-01-21", to: "2026-01-31" }).map(r => r.key);
  assert.deepStrictEqual(ranged, ["testify:T1", "settlement:MS1"]);
  assert.deepStrictEqual(P.find(c(), { kinds: ["money"] }).map(r => r.key), ["money:L2", "money:L1"]);
});

test("build uses picked records and totals money; html and csv", () => {
  const d = c();
  P.save(d, { query: "valley grain", title: "Valley Grain short pay", picked: ["money:L1", "settlement:MS1", "money:L1"] });
  assert.deepStrictEqual(P.read(d).picked, ["money:L1", "settlement:MS1"]);
  const b = P.build(d);
  assert.strictEqual(b.rows.length, 2);
  assert.strictEqual(b.moneyIn, 410000 + 410000);
  assert.match(P.html(b, { owner: "Hill Farm" }), /Valley Grain short pay[\s\S]*Prepared by[\s\S]*doesn't say what the records prove/);
  assert.match(P.csv(b), /^#,Date,Kind,Record,Details,Amount\n1,2026-01-30,Settlement/);
  assert.match(P.summaryText(b), /2 records from 2026-01-30 to 2026-02-01/);
  assert.ok(P.save(d, { from: "January" }).error);
  assert.strictEqual(P.summaryText(P.build({}, {})), "No records match.");
});
