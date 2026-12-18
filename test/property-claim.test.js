// Homeowners or renters insurance claim (#1030)
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../modules/property-claim");

test("set and items validate", () => {
  const c = {};
  assert.match(P.set(c, { kind: "car" }).error, /kind is one of home, renters, condo/);
  assert.match(P.set(c, { lossOn: "June 1" }).error, /YYYY-MM-DD/);
  assert.match(P.set(c, { decision: "maybe" }).error, /decision is one of paid, partial, denied/);
  P.set(c, { insurer: "Acme", deductible: "$1,000", suitYears: "2", citesPolicy: "yes" });
  assert.deepEqual([P.read(c).deductible, P.read(c).suitYears, P.read(c).citesPolicy, P.read(c).valuation], [100000, 2, true, "rcv"]);
  assert.match(P.addItem(c, {}).error, /what the item was/);
  const x = P.addItem(c, { what: "TV", rcv: "900", replaced: true }).item;
  assert.deepEqual([x.id, x.rcv, x.replaced], ["I1", 90000, true]);
  assert.match(P.updateItem(c, "I9", {}).error, /No item/);
  assert.equal(P.removeItem(c, "I1").ok, true);
});

test("analysis: windows, depreciation owed, short pay, appraisal, suit limit", () => {
  const c = {};
  P.set(c, { insurer: "Acme", lossOn: "2026-06-01", reportedOn: "2026-06-02", proofOn: "2026-10-01", suitYears: "1", ale: "2000", alePaid: "500" });
  P.addItem(c, { what: "TV", cost: "800", rcv: "900", paid: "500", held: "200", replaced: true });
  P.addItem(c, { what: "Couch", rcv: "1500", paid: "1500" });
  let A = P.analysis(c, { today: "2026-12-18" });
  assert.deepEqual([A.claimed, A.paid, A.heldOwed, A.owedHeld, A.short, A.aleOwed], [240000, 200000, 20000, ["I1"], ["I1"], 150000]);
  assert.deepEqual([A.ackBy, A.noAck, A.decideBy, A.noDecision, A.suitBy, A.suitNear], ["2026-06-17", true, "2026-11-10", true, "2027-06-01", false]);
  assert.equal(P.analysis(c, { today: "2027-04-15" }).suitNear, true);
  assert.equal(P.analysis(c, { today: "2027-06-02" }).suitPassed, true);
  P.set(c, { valuation: "acv", decision: "partial", ackOn: "2026-06-10" });
  A = P.analysis(c, { today: "2026-12-18" });
  assert.deepEqual([A.owedHeld, A.appraisal, A.noAck, A.noDecision], [[], true, false, false]);
  P.set(c, { decision: "denied" });
  assert.equal(P.analysis(c).noCite, true);
  const w = P.warnings(c, { today: "2026-12-18" }).join(" ");
  assert.match(w, /doesn't quote the policy language/);
  assert.match(w, /suit limit: a lawsuit must be filed by June 1, 2027/);
  assert.match(w, /Information, not legal advice\.$/);
});

test("deadlines and drafts", () => {
  const c = {};
  P.set(c, { insurer: "Acme <Mutual>", lossOn: "2026-06-01", reportedOn: "2026-12-10", proofOn: "2026-12-12", suitYears: "1", policyNo: "H-1", claimNo: "C-9" });
  P.addItem(c, { what: "Laptop", age: "2", cost: "1200", rcv: "1300" });
  assert.deepEqual(P.deadlineEntries(c, { today: "2026-12-18" }).map(e => [e.id, e.due]), [["prc-ack", "2026-12-25"], ["prc-decision", "2027-01-21"], ["prc-suit", "2027-06-01"]]);
  const proof = P.proofHtml(c, { name: "Pat", today: "2026-12-18" });
  assert.match(proof, /Acme &lt;Mutual&gt;/);
  assert.match(proof, /policy H-1, claim C-9/);
  assert.match(proof, /Laptop<\/td><td[^>]*>2 yr/);
  assert.match(P.fileHtml(c), /specific policy language/);
  assert.match(P.appraisalHtml(c), /demand appraisal/);
  P.set(c, { decision: "denied" });
  assert.match(P.complaintHtml(c, { today: "2026-12-18" }), /does not cite the policy language/);
});
