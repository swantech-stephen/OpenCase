// Sick pet from a breeder or store (#1041)
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../modules/pet-purchase");

test("record and visits validate", () => {
  const c = {};
  assert.match(P.set(c, { sellerKind: "farm" }).error, /sellerKind is one of/);
  assert.match(P.set(c, { boughtOn: "June" }).error, /boughtOn should be/);
  assert.equal(P.set(c, { seller: "Pups R Us", price: "$1,200" }).record.price, 120000);
  assert.match(P.addVisit(c, { date: "x", diagnosis: "Parvo" }).error, /date should be/);
  assert.match(P.addVisit(c, { date: "2026-12-01", diagnosis: "" }).error, /diagnosis is required/);
  assert.equal(P.addVisit(c, { date: "2026-12-01", diagnosis: "Parvo", cost: "450" }).item.id, "V1");
  assert.equal(P.updateVisit(c, "V1", { certified: true }).item.certified, true);
  assert.match(P.updateVisit(c, "V5", {}).error, /No visit V5/);
  assert.equal(P.removeVisit(c, "V1").ok, true);
});

test("windows, certification, notice, papers and costs", () => {
  const c = {}, today = "2026-12-18";
  P.set(c, { seller: "Pups R Us", boughtOn: "2026-12-01", price: "1200", papersPromised: true });
  P.addVisit(c, { date: "2026-12-08", diagnosis: "Parvo", cost: "450" });
  P.addVisit(c, { date: "2026-12-17", diagnosis: "Kennel cough", cost: "90" });
  P.addVisit(c, { date: "2026-12-16", diagnosis: "Hip dysplasia", congenital: true, certified: true, cost: "300" });
  let A = P.analysis(c, { today });
  assert.deepEqual([A.illnessEnds, A.qualifying, A.uncertified, A.outside, A.vetTotal, A.papersMissing, A.usedDefaults], ["2026-12-15", 2, 1, 1, 84000, true, true]);
  const w = P.warnings(c, { today }).join("\n");
  for (const s of ["Using 14 days for illness", "2 vet findings fall inside", "1 without a written vet certification", "1 vet finding falls outside", "papers were promised", "$840.00", "Information, not legal advice."]) assert.ok(w.includes(s), s);
  P.set(c, { noticeDays: "2" });
  A = P.analysis(c, { today });
  assert.deepEqual([A.noticeBy, A.noticeLate], ["2026-12-18", false]);
  assert.deepEqual(P.deadlineEntries(c, { today }).map(e => [e.id, e.due]), [["pup-notice", "2026-12-18"]]);
  assert.deepEqual(P.deadlineEntries(c, { today: "2026-12-10" }).map(e => e.id), ["pup-illness", "pup-notice"]);
  assert.match(P.warnings(c, { today: "2026-12-20" }).join("\n"), /that was December 18, 2026/);
});

test("drafts", () => {
  const c = {};
  P.set(c, { seller: "Pups <R> Us", sellerKind: "store", pet: "Beagle puppy", boughtOn: "2026-12-01", price: "1200", papersPromised: true, notifiedOn: "2026-12-10" });
  P.addVisit(c, { date: "2026-12-08", diagnosis: "Parvo", cost: "450", certified: true });
  const d = P.demandHtml(c, { name: "Pat" });
  for (const s of ["Pups &lt;R&gt; Us", "Beagle puppy, bought December 1, 2026 for $1,200.00", "Parvo, $450.00, certified in writing by the vet (7 days after purchase)", "papers you promised", "reimburse the vet costs of $450.00", "Pat"]) assert.ok(d.includes(s), s);
  assert.match(P.complaintHtml(c), /Pet store Pups &lt;R&gt; Us[\s\S]*told the seller on December 10, 2026/);
  assert.match(P.smallClaimsHtml(c), /Amount: \$1,200\.00/);
});
