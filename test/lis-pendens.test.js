const test = require("node:test");
const assert = require("node:assert");
const LisPendens = require("../modules/lis-pendens");

test("a count must involve the property", () => {
  const money = { counts: [{ title: "Breach of contract", description: "Damages of $40,000." }] };
  assert.strictEqual(LisPendens.involvesProperty(money), false);
  assert.ok(LisPendens.warnings(money).some(w => /slander of title/.test(w)));
  const land = { counts: [{ title: "Count II: Quiet title", description: "Plaintiff owns the parcel." }, { title: "Fraud" }, { title: "Count III", description: "Set aside the deed as a fraudulent conveyance." }] };
  assert.deepStrictEqual(LisPendens.propertyCounts(land).map(c => c.title), ["Count II: Quiet title", "Count III"]);
  assert.ok(!LisPendens.warnings(land).some(w => /slander/.test(w)));
  const relief = { counts: [] };
  LisPendens.set(relief, { relief: "Specific performance of the contract to sell the lot." });
  assert.strictEqual(LisPendens.involvesProperty(relief), true);
});

test("property checks and the cancellation reminder", () => {
  const c = { counts: [{ title: "Quiet title" }] };
  assert.ok(LisPendens.addProperty(c, {}).error);
  LisPendens.addProperty(c, { address: "12 Elm St" });
  let w = LisPendens.warnings(c, { law: "GA" });
  assert.ok(w.some(x => /street address/.test(x)));
  assert.ok(w.some(x => /Enter the county/.test(x)));
  LisPendens.set(c, { properties: [{ description: "All that tract or parcel of land lying in Land Lot 12 of the 17th District, Cobb County, Georgia, being Lot 4, Block B", county: "Cobb" }], recordedOn: "2026-02-01", endedOn: "2026-09-01" });
  w = LisPendens.warnings(c, { law: "GA" });
  assert.deepStrictEqual(w.length, 1);
  assert.match(w[0], /44-14-613/);
});

test("the notice and the cancellation", () => {
  const c = { counts: [{ title: "Quiet title" }] };
  LisPendens.set(c, { properties: [{ description: "Lot 4, Block B, Land Lot 12, 17th District", county: "Cobb", owner: "John Roe", parcel: "17-0012-004" }], recordedOn: "2026-02-01", book: "1234", page: "56" });
  const n = LisPendens.noticeHtml(c, { law: "GA", court: "Superior Court of Cobb County", plaintiff: "Pat Doe", defendant: "John Roe", caseNumber: "26-1-0001", filedOn: "2026-01-15" });
  assert.match(n, /O\.C\.G\.A\. § 44-14-610/);
  assert.match(n, /January 15, 2026/);
  assert.match(n, /Relief sought as to the property: Quiet title/);
  assert.match(n, /Parcel ID: 17-0012-004/);
  const x = LisPendens.cancellationHtml(c, { law: "GA", plaintiff: "Pat Doe", defendant: "John Roe" });
  assert.match(x, /Deed Book 1234, Page 56/);
  assert.match(x, /February 1, 2026/);
});
