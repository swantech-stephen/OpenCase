const test = require("node:test");
const assert = require("node:assert");
const K = require("../modules/keep-or-shred");

const base = () => ({
  matterType: "personal",
  payments: { lines: [{ date: "2015-03-01" }, { date: "2017-06-01" }, { date: "2024-01-05" }] },
  vehicleTrips: [{ on: "2016-01-01" }],
  pesticideRecords: { applications: [{ id: "a", on: "2014-05-01" }] }
});

test("minusYears handles fractions and month ends", () => {
  assert.strictEqual(K.minusYears("2026-12-19", 7), "2019-12-19");
  assert.strictEqual(K.minusYears("2026-03-31", 0.5), "2025-09-30");
});

test("nothing is ready until a period is set, then older records are counted", () => {
  const c = base();
  let s = K.status(c, { today: "2026-12-19" });
  assert.strictEqual(s.ready.length, 0);
  assert.ok(s.unset.includes("money"));
  assert.match(K.summaryText(s), /No keep period set for Money lines/);
  K.setYears(c, "money", 7);
  s = K.status(c, { today: "2026-12-19" });
  const m = s.rows.find(r => r.id === "money");
  assert.strictEqual(m.cutoff, "2019-12-19");
  assert.strictEqual(m.older, 2);
  assert.strictEqual(m.oldest, "2015-03-01");
  assert.deepStrictEqual(s.ready.map(r => r.id), ["money"]);
});

test("logging cleared records takes them off the ready count", () => {
  const c = base();
  K.setYears(c, "money", 7);
  const r = K.logCleared(c, { kind: "money", through: "2015-12-31", how: "shredded", on: "2026-12-19" });
  assert.ok(r.entry);
  const m = K.status(c, { today: "2026-12-19" }).rows.find(x => x.id === "money");
  assert.strictEqual(m.older, 1);
  assert.strictEqual(m.clearedThrough, "2015-12-31");
  assert.match(K.logHtml(c, { owner: "Sam", today: "2026-12-19" }), /Shredded.*2015-12-31|2015-12-31.*Shredded/s);
  assert.strictEqual(K.removeCleared(c, r.entry.id).removed, 1);
});

test("a hold or a lawsuit stops everything from being ready or logged", () => {
  const c = base();
  K.setYears(c, "money", 7);
  K.setHold(c, true, "dispute with the co-op");
  let s = K.status(c, { today: "2026-12-19" });
  assert.strictEqual(s.ready.length, 0);
  assert.match(K.summaryText(s), /co-op/);
  assert.match(K.logCleared(c, { kind: "money", through: "2015-12-31" }).error, /hold/);
  K.setHold(c, false);
  c.matterType = "lawsuit";
  s = K.status(c, { today: "2026-12-19" });
  assert.ok(s.hold.some(h => /lawsuit/.test(h)));
  assert.strictEqual(s.ready.length, 0);
});

test("bad input is refused and farm kinds can be left out", () => {
  const c = base();
  assert.ok(K.setYears(c, "nope", 3).error);
  assert.ok(K.setYears(c, "money", -2).error);
  assert.ok(K.logCleared(c, { kind: "money", through: "last year" }).error);
  K.setYears(c, "money", 7); K.setYears(c, "money", "");
  assert.deepStrictEqual(K.read(c).years, {});
  assert.ok(!K.status(c, { farm: false }).rows.some(r => r.id === "pesticide"));
  assert.deepStrictEqual(K.read({ keepPlan: { years: { money: "x", bogus: 3 }, cleared: [{ id: "1", kind: "money", through: "bad" }] } }), { years: {}, hold: false, holdNote: "", cleared: [] });
});
