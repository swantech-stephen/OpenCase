// Car add-on refunds (#1002)
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../modules/car-addons");

const base = () => { const c = {}; C.set(c, { dealer: "Auto Mart", boughtOn: "2026-01-01", endedOn: "2027-01-01", endReason: "payoff" }); return c; };

test("set and addAddon validate", () => {
  const c = base();
  assert.match(C.set(c, { endReason: "sold" }).error, /payoff/);
  assert.match(C.set(c, { boughtOn: "Jan 1" }).error, /YYYY-MM-DD/);
  assert.match(C.addAddon(c, { kind: "gap" }).error, /price/);
  assert.match(C.addAddon(c, { kind: "boat", price: "5" }).error, /./);
  assert.equal(C.addAddon(c, { kind: "gap", price: "800", months: "60" }).item.id, "A1");
  assert.equal(C.addAddon(c, { kind: "service", price: "2000", months: "48", fee: "50" }).item.id, "A2");
  assert.match(C.updateAddon(c, "A9", {}).error, /No add-on/);
  assert.equal(C.removeAddon(c, "A1").error, undefined);
  assert.deepEqual(C.read(c).addons.map(x => x.id), ["A2"]);
});

test("pro rata estimates, fees, not agreed and totals", () => {
  const c = base();
  C.addAddon(c, { kind: "gap", price: "800", months: "60" });
  C.addAddon(c, { kind: "service", price: "2000", months: "48", fee: "50" });
  C.addAddon(c, { kind: "theft", price: "300", agreed: "no" });
  const A = C.analysis(c), r = id => A.rows.find(x => x.id === id).due;
  assert.ok(r("A1") > 63000 && r("A1") < 65000, String(r("A1")));
  assert.ok(r("A2") > 144000 && r("A2") < 146000, String(r("A2")));
  assert.equal(r("A3"), 30000);
  assert.equal(A.due, r("A1") + r("A2") + r("A3"));
  assert.deepEqual(A.notAgreed, ["A3"]);
});

test("total loss: GAP shows no refund; refunds reduce what's owed; overdue after the wait", () => {
  const c = base();
  C.set(c, { endReason: "total" });
  C.addAddon(c, { kind: "gap", price: "800", months: "60" });
  C.addAddon(c, { kind: "tire", price: "600", months: "36" });
  const A = C.analysis(c);
  assert.equal(A.rows[0].due, 0);
  C.set(c, { requestedOn: "2026-01-02" });
  assert.ok(C.analysis(c).overdue);
  C.updateAddon(c, "A2", { refunded: String(A.rows[1].due / 100), refundedOn: "2027-02-01" });
  const B = C.analysis(c);
  assert.equal(B.short, 0);
  assert.equal(B.overdue, false);
});

test("warnings, drafts and deadline", () => {
  const c = base();
  C.addAddon(c, { kind: "service", name: "Shield Plus", price: "2000", months: "48" });
  C.set(c, { requestedOn: "2027-01-05" });
  assert.match(C.warnings(c).at(-1), /Information, not legal advice\.$/);
  for (const h of [C.cancelHtml(c, { name: "Pat" }), C.followupHtml(c, { name: "Pat" }), C.agHtml(c, { name: "Pat" })]) assert.match(h, /Shield Plus/);
  assert.deepEqual(C.deadlineEntries(c).map(e => [e.id, e.due]), [["cad-refund", "2027-02-04"]]);
});
