// Car lease end charges (#1021)
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../modules/car-lease-end");

const seed = () => {
  const c = {};
  L.set(c, { lessor: "AutoFin", vin: "1abc", allowedMiles: "36,000", perMile: "0.25", startMiles: "10", returnMiles: "37010", billOn: "2026-12-01" });
  L.addCharge(c, { kind: "mileage", amount: "500" });
  L.addCharge(c, { kind: "wear", item: "Door ding", amount: "300", inGuide: "yes" });
  L.addCharge(c, { kind: "disposition", amount: "395" });
  return c;
};

test("set and addCharge validate", () => {
  const c = {};
  assert.match(L.set(c, { billOn: "12/1/2026" }).error, /YYYY-MM-DD/);
  assert.equal(L.set(c, { vin: "1abc", perMile: "$0.30" }).record.perMile, 30);
  assert.equal(L.read(c).vin, "1ABC");
  assert.match(L.addCharge(c, {}).error, /amount/);
  assert.match(L.addCharge(c, { amount: 5, kind: "vibes" }).error, /kind is one of/);
  assert.match(L.addCharge(c, { amount: 5, inGuide: "maybe" }).error, /inGuide/);
  assert.equal(L.addCharge(c, { amount: 5 }).item.kind, "wear");
  assert.match(L.updateCharge(c, "C9", {}).error, /No charge/);
  assert.equal(L.removeCharge(c, "C1").ok, true);
});

test("analysis checks mileage and flags wear, photos, report and disposition", () => {
  const c = seed();
  let A = L.analysis(c, { today: "2026-12-25" });
  assert.deepEqual([A.driven, A.overMiles, A.mileageDue, A.mileageOver], [37000, 1000, 25000, 25000]);
  assert.deepEqual([A.normalWear, A.noPhoto, A.noReport, A.dispoWaive, A.near], [["C2"], ["C2"], true, [], true]);
  L.set(c, { stayed: true, gotReport: "yes" });
  L.updateCharge(c, "C2", { photo: true });
  A = L.analysis(c, { today: "2026-12-25" });
  assert.deepEqual([A.dispoWaive, A.noReport, A.noPhoto], [["C3"], false, []]);
  L.updateCharge(c, "C1", { amount: "250" });
  assert.equal(L.analysis(c).mileageOver, 0);
  L.updateCharge(c, "C3", { status: "waived" });
  assert.equal(L.analysis(c).disputed, 55000);
});

test("warnings, drafts and deadlines", () => {
  const c = seed();
  const w = L.warnings(c, { today: "2026-12-25" }).join(" ");
  assert.match(w, /\$250\.00 more than the odometer supports/);
  assert.match(w, /Ask that it be removed as normal wear/);
  assert.match(w, /Information, not legal advice\.$/);
  assert.match(L.disputeHtml(c, { today: "2026-12-25" }), /this is normal wear under your own wear guide/);
  assert.match(L.reportHtml(c, {}), /wear-and-use guide/);
  assert.match(L.agHtml(c, {}), /AutoFin/);
  assert.deepEqual(L.deadlineEntries(c).map(e => [e.id, e.due]), [["cln-dispute", "2026-12-31"]]);
  L.set(c, { disputeOn: "2026-12-20" });
  assert.deepEqual(L.deadlineEntries(c).map(e => [e.id, e.due]), [["cln-reply", "2027-01-19"]]);
});
