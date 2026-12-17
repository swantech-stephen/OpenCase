const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/moving-claim");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and totals: full value vs 60 cents a pound", () => {
  const c = {};
  assert.ok(M.set(c, { valuation: "gold" }).error);
  assert.ok(M.set(c, { deliveredOn: "June 1" }).error);
  assert.ok(M.addItem(c, { value: "10" }).error);
  assert.ok(M.addItem(c, { what: "Lamp" }).error);
  assert.ok(M.removeItem(c, "nope").error);
  M.addItem(c, { what: "Dresser", kind: "damaged", value: "800", repair: "300", pounds: "120" });
  M.addItem(c, { what: "TV", kind: "lost", value: "600", pounds: "20" });
  const full = M.totals(c);
  assert.deepStrictEqual([full.full, full.released, full.claim], [90000, 8400, 90000]);
  M.set(c, { valuation: "released" });
  assert.strictEqual(M.totals(c).claim, 8400);
});

test("the claim clock, the 110% rule and the stage", () => {
  const c = {};
  M.set(c, { deliveredOn: "2099-01-31", estimateKind: "nonbinding", estimate: "2000", demanded: "3000" });
  const d = M.dates(c);
  assert.strictEqual(d.claimBy, "2099-10-31");
  assert.strictEqual(d.overcharge, 80000);
  assert.strictEqual(M.stage(c, { today: "2099-02-01" }).stage, "file");
  M.set(c, { claimFiledOn: "2099-02-01" });
  assert.strictEqual(M.stage(c, { today: "2099-03-15" }).stage, "no-ack");
  M.set(c, { acknowledgedOn: "2099-02-10" });
  assert.strictEqual(M.stage(c, { today: "2099-07-01" }).stage, "late");
  M.set(c, { decision: "denied", decidedOn: "2099-06-01" });
  assert.strictEqual(M.dates(c).suitBy, "2101-06-01");
  assert.ok(DeadlineRules.list(c, { now: "2099-06-02" }).some(x => x.id === "mvc-suit"));
});

test("drafts name the mover and the items", () => {
  const c = {};
  M.set(c, { mover: "Swift Van Lines", usdot: "123456", bolNumber: "B-9", deliveredOn: "2099-01-31" });
  M.addItem(c, { what: "Oak dresser", value: "800", repair: "300" });
  for (const h of [M.claimHtml(c, { name: "Pat" }), M.followupHtml(c, { name: "Pat" }), M.complaintHtml(c, {}), M.arbitrationHtml(c, {})]) assert.match(h, /Swift Van Lines/);
  assert.match(M.claimHtml(c, {}), /Oak dresser/);
  assert.ok(M.warnings(c).length >= 0);
});
