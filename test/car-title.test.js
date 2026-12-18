// Car title or registration problem (#1036)
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../modules/car-title");

test("vehicle and contacts validate", () => {
  const c = {};
  assert.match(C.set(c, { status: "lost" }).error, /status is one of/);
  assert.match(C.set(c, { brand: "fire" }).error, /brand is one of/);
  assert.match(C.set(c, { year: "21" }).error, /four digits/);
  assert.match(C.set(c, { boughtOn: "June" }).error, /boughtOn should be/);
  assert.equal(C.set(c, { vin: "1hgcm82633a004352", price: "$8,500" }).record.vin, "1HGCM82633A004352");
  assert.match(C.addContact(c, { date: "2026-11-01", who: "cop" }).error, /who is one of/);
  assert.equal(C.addContact(c, { date: "2026-11-01", who: "seller", note: "Said next week" }).item.id, "C1");
  assert.match(C.removeContact(c, "C9").error, /No contact C9/);
  assert.equal(C.removeContact(c, "C1").ok, true);
});

test("tag, delivery, lien, brand and VIN", () => {
  const c = {}, today = "2026-12-18";
  C.set(c, { vin: "1HGCM82633A00435", seller: "Lot Motors", boughtOn: "2026-11-01", tagExpires: "2026-12-25", brand: "flood" });
  const A = C.analysis(c, { today });
  assert.deepEqual([A.tagLeft, A.tagNear, A.deliverBy, A.notDelivered, A.hiddenBrand, A.badVin], [7, true, "2026-12-01", true, true, true]);
  const w = C.warnings(c, { today }).join("\n");
  for (const s of ["17 letters", "runs out in 7 days", "30 days have passed", "branded flood", "Information, not legal advice."]) assert.ok(w.includes(s), s);
  assert.deepEqual(C.deadlineEntries(c, { today }).map(e => [e.id, e.due]), [["ctt-tag", "2026-12-25"]]);
  C.set(c, { status: "lien", lender: "Car Credit", paidOffOn: "2026-11-01", releaseDays: "10", disclosed: true });
  const B = C.analysis(c, { today });
  assert.deepEqual([B.tagLeft, B.releaseBy, B.releaseLate, B.hiddenBrand], [null, "2026-11-11", true, false]);
  assert.match(C.warnings(c, { today }).join("\n"), /gives the lender 10 days/);
  assert.deepEqual(C.deadlineEntries(c, { today }).map(e => e.id), ["ctt-release"]);
});

test("drafts", () => {
  const c = {};
  C.set(c, { year: "2018", make: "Honda", model: "Civic", vin: "1HGCM82633A004352", seller: "Lot <Motors>", boughtOn: "2026-11-01", price: "8500", tagExpires: "2026-12-01", lender: "Car Credit", paidOffOn: "2026-11-01", releaseDays: "10", brand: "salvage" });
  C.addContact(c, { date: "2026-11-20", who: "seller", note: "Said title is lost" });
  assert.match(C.titleHtml(c, { name: "Pat", today: "2026-12-18" }), /Lot &lt;Motors&gt;[\s\S]*2018 Honda Civic, VIN 1HGCM82633A004352[\s\S]*\$8,500\.00[\s\S]*ran out on December 1, 2026[\s\S]*Pat/);
  assert.match(C.releaseHtml(c), /Car Credit[\s\S]*within 10 days/);
  const comp = C.complaintHtml(c, { today: "2026-12-18" });
  for (const s of ["dealer licensing board", "wasn't delivered within 30 days", "branded salvage", "Said title is lost"]) assert.ok(comp.includes(s), s);
});
