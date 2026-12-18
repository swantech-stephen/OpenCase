// Hospital financial assistance (#1020)
const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../modules/hospital-aid");

const seed = () => { const c = {}; H.set(c, { hospital: "St Mary", nonprofit: "yes", fullPct: 200, discountPct: 400, household: 3, income: "40000" }); H.addBill(c, { date: "2026-06-01", amount: "8000" }); return c; };

test("set, addBill and addCollection validate", () => {
  const c = {};
  assert.match(H.set(c, { household: 0 }).error, /household/);
  assert.match(H.set(c, { fullPct: "lots" }).error, /percent/);
  assert.match(H.set(c, { decision: "maybe" }).error, /decision/);
  assert.match(H.set(c, { appliedOn: "6/1/2026" }).error, /YYYY-MM-DD/);
  assert.match(H.addBill(c, { date: "2026-06-01" }).error, /amount/);
  assert.match(H.addCollection(c, { date: "2026-06-01", action: "yell" }).error, /action is one of/);
  H.addBill(c, { date: "2026-06-10", amount: 100 }); H.addBill(c, { date: "2026-06-01", amount: 100 });
  assert.equal(H.read(c).firstBillOn, "2026-06-01");
  assert.equal(H.remove(c, "B1").ok, true);
  assert.match(H.remove(c, "B1").error, /No B1/);
});

test("poverty level and likely assistance", () => {
  const c = seed();
  assert.equal(H.povertyPct(H.read(c)), 150);
  assert.equal(H.analysis(c).likely, "full");
  H.set(c, { income: "90000" });
  assert.equal(H.analysis(c).likely, "partial");
  H.set(c, { income: "200000" });
  assert.equal(H.analysis(c).likely, "over");
});

test("collection too early, while pending, and the windows", () => {
  const c = seed();
  H.addCollection(c, { date: "2026-08-01", action: "report", by: "ABC" });
  H.addCollection(c, { date: "2026-08-02", action: "collector" });
  let A = H.analysis(c, { today: "2026-12-30" });
  assert.deepEqual([A.applyBy, A.ecaFrom, A.tooEarly, A.near, A.missed], ["2027-01-27", "2026-09-29", ["C1"], true, false]);
  H.set(c, { appliedOn: "2026-12-31" });
  H.addCollection(c, { date: "2027-01-10", action: "lawsuit" });
  A = H.analysis(c, { today: "2027-02-15" });
  assert.deepEqual([A.whilePending, A.noDecision, A.near], [["C3"], true, false]);
  H.set(c, { nonprofit: "no" });
  assert.deepEqual(H.analysis(c, { today: "2027-02-15" }).tooEarly, []);
});

test("warnings, drafts and deadlines", () => {
  const c = seed();
  const w = H.warnings(c, { today: "2026-07-01" }).join(" ");
  assert.match(w, /about 150% of the 2025 poverty guideline, within the policy's free-care limit/);
  assert.match(w, /Information, not legal advice\.$/);
  assert.match(H.applicationHtml(c, {}), /household has 3 people/);
  H.addCollection(c, { date: "2026-08-01", action: "report", by: "ABC" });
  assert.match(H.pauseHtml(c, {}), /Reported to credit bureaus by ABC/);
  H.set(c, { decision: "denied", decidedOn: "2026-09-01" });
  assert.match(H.appealHtml(c, {}), /free care up to 200%/);
  assert.deepEqual(H.deadlineEntries(c).map(e => [e.id, e.due]), [["hfa-apply", "2027-01-27"], ["hfa-collection", "2026-09-29"]]);
  H.set(c, { decision: "", appliedOn: "2026-07-01", docsSentOn: "2026-07-10" });
  assert.deepEqual(H.deadlineEntries(c).map(e => [e.id, e.due]), [["hfa-decision", "2026-08-09"]]);
});
