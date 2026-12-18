// Lost or damaged package claim (#1018)
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../modules/package-claim");

test("addShipment and updateShipment validate", () => {
  const c = {};
  assert.match(P.addShipment(c, {}).error, /tracking number, the seller or the item/);
  assert.match(P.addShipment(c, { tracking: "1", carrier: "pony" }).error, /carrier is one of/);
  assert.match(P.addShipment(c, { tracking: "1", shippedOn: "12/1/2026" }).error, /YYYY-MM-DD/);
  const x = P.addShipment(c, { tracking: "9400", value: "$1,250.50", proof: "yes" }).item;
  assert.deepEqual([x.id, x.carrier, x.value, x.proof, x.status], ["S1", "usps", 125050, true, "open"]);
  assert.match(P.updateShipment(c, "S1", { sellerAnswer: "maybe" }).error, /sellerAnswer is one of/);
  assert.match(P.updateShipment(c, "S9", {}).error, /No shipment/);
  assert.equal(P.removeShipment(c, "S1").ok, true);
});

test("claim windows by carrier", () => {
  const c = {};
  const u = P.addShipment(c, { carrier: "usps", tracking: "1", shippedOn: "2026-12-10", problem: "lost" }).item;
  assert.deepEqual(P.claimWindow(u), { opens: "2026-12-25", closes: "2027-02-08" });
  const f = P.addShipment(c, { carrier: "ups", tracking: "2", expectedOn: "2026-10-25", problem: "damaged" }).item;
  assert.deepEqual(P.claimWindow(f), { opens: "", closes: "2026-12-24" });
  const o = P.addShipment(c, { carrier: "other", tracking: "3", expectedOn: "2026-10-25", problem: "lost" }).item;
  assert.equal(P.claimWindow(o).closes, "");
});

test("analysis flags near, too early, missed, above coverage and seller refused", () => {
  const c = {};
  P.addShipment(c, { carrier: "usps", tracking: "1", seller: "Shoe Co", value: "250", shippedOn: "2026-12-10", problem: "lost" });
  P.addShipment(c, { carrier: "ups", tracking: "2", value: "300", expectedOn: "2026-10-25", problem: "damaged" });
  P.addShipment(c, { carrier: "fedex", tracking: "3", value: "50", expectedOn: "2026-01-01", problem: "misdelivered", sellerOn: "2026-01-05", sellerAnswer: "refused", proof: true });
  const A = P.analysis(c, { today: "2026-12-18" });
  assert.deepEqual([A.tooEarly, A.near, A.missed, A.overCover, A.sellerRefused, A.noProof, A.noSeller], [["S1"], ["S2"], ["S3"], ["S2"], ["S3"], ["S1", "S2"], ["S1"]]);
  assert.equal(A.owed, 60000);
  P.updateShipment(c, "S2", { claimOn: "2026-11-01", insured: "400" });
  const B = P.analysis(c, { today: "2026-12-18" });
  assert.deepEqual([B.near, B.overCover, B.overdue], [[], [], ["S2"]]);
});

test("warnings, drafts and deadlines", () => {
  const c = {};
  P.set(c, { payWith: "credit" });
  P.addShipment(c, { carrier: "fedex", tracking: "3", seller: "TV Mart", item: "TV", expectedOn: "2099-01-01", problem: "misdelivered", sellerAnswer: "refused" });
  const w = P.warnings(c, { today: "2099-01-10" }).join(" ");
  assert.match(w, /credit card dispute for goods not received/);
  assert.match(w, /Information, not legal advice\.$/);
  assert.match(P.carrierHtml(c, {}), /FedEx tracking 3: TV from TV Mart/);
  assert.match(P.sellerHtml(c, {}), /TV Mart/);
  assert.match(P.cardHtml(c, {}), /Card issuer/);
  assert.deepEqual(P.deadlineEntries(c).map(e => [e.id, e.due]), [["pkg-S1-claim", "2099-03-02"]]);
  P.updateShipment(c, "S1", { claimOn: "2099-01-05" });
  assert.deepEqual(P.deadlineEntries(c).map(e => [e.id, e.due]), [["pkg-S1-reply", "2099-02-04"]]);
});
