// Rent increase notice (#998)
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../modules/rent-increase");

const base = () => { const c = {}; R.set(c, { landlord: "Oak Street Rentals", address: "12 Oak St #3", oldRent: "1,500", newRent: "$1800", noticeOn: "2026-11-01", effectiveOn: "2026-12-01", noticeDays: "60" }); return c; };

test("set validates and stores money in cents", () => {
  const c = base(), t = R.read(c);
  assert.equal(t.oldRent, 150000); assert.equal(t.newRent, 180000); assert.equal(t.noticeDays, 60);
  assert.match(R.set(c, { noticeOn: "11/01/2026" }).error, /YYYY-MM-DD/);
  assert.match(R.set(c, { leaseKind: "yearly" }).error, /fixed, monthly, unsure/);
  assert.match(R.set(c, { noticeDays: "2.5" }).error, /whole number/);
  assert.match(R.set(c, { capPct: "0" }).error, /percent/);
  assert.equal(R.set(c, { capPct: "5%" }).record.capPct, 5);
  assert.equal(R.read({ rentIncrease: { leaseKind: "bogus", oldRent: -5 } }).leaseKind, "unsure");
});

test("analysis: raise, short notice, mid-lease, cap and retaliation", () => {
  const c = base();
  let A = R.analysis(c);
  assert.equal(A.raise, 30000); assert.equal(A.raiseYear, 360000); assert.equal(A.pct, 20);
  assert.equal(A.given, 30); assert.equal(A.earliest, "2026-12-31"); assert.equal(A.short, true);
  assert.equal(A.duringLease, false); assert.equal(A.overCap, false);
  R.set(c, { leaseKind: "fixed", leaseEnds: "2027-03-31", capped: "yes", capPct: 10 });
  R.addComplaint(c, { date: "2026-09-15", what: "Heater broken" });
  R.addComplaint(c, { date: "2025-01-10", what: "Old leak" });
  R.addComplaint(c, { date: "2026-11-20", what: "After the notice" });
  A = R.analysis(c);
  assert.equal(A.duringLease, true); assert.equal(A.overCap, true);
  assert.deepEqual(A.recent, ["R1"]);
  R.set(c, { noticeDays: 30 });
  assert.equal(R.analysis(c).short, false);
});

test("complaints are validated, sorted and removable", () => {
  const c = base();
  assert.match(R.addComplaint(c, { date: "", what: "x" }).error, /YYYY-MM-DD/);
  assert.match(R.addComplaint(c, { date: "2026-10-01" }).error, /what you asked/);
  R.addComplaint(c, { date: "2026-10-01", what: "b" }); R.addComplaint(c, { date: "2026-09-01", what: "a" });
  assert.deepEqual(R.read(c).complaints.map(x => x.what), ["a", "b"]);
  assert.equal(R.removeComplaint(c, "R1").removed, "R1");
  assert.match(R.removeComplaint(c, "R9").error, /No request/);
});

test("warnings end with the disclaimer and name the problems", () => {
  const c = base(); R.set(c, { leaseKind: "fixed", leaseEnds: "2027-03-31", capped: "yes", capPct: 5 });
  const w = R.warnings(c, { today: "2026-11-05" }).join("\n");
  assert.match(w, /can't take effect before about 2026-12-31/);
  assert.match(w, /before your lease ends/);
  assert.match(w, /above the 5% cap/);
  assert.match(w, /under protest/);
  assert.equal(R.warnings({}).at(-1), "Information, not legal advice.");
  assert.match(R.warnings({}).join(" "), /notice period your state or city requires/);
});

test("drafts list the reasons and escape input", () => {
  const c = base(); R.set(c, { landlord: "<b>Oak</b>", leaseKind: "fixed", leaseEnds: "2027-03-31" });
  const h = R.correctHtml(c, { name: "Pat Lee", today: "2026-11-05" });
  assert.match(h, /&lt;b&gt;Oak/); assert.doesNotMatch(h, /<b>Oak/);
  assert.match(h, /at least 60 days/); assert.match(h, /lease runs until March 31, 2027/);
  assert.match(h, /continue to pay \$1,500\.00/);
  R.addComplaint(c, { date: "2026-10-01", what: "Mold in bathroom" });
  assert.match(R.boardHtml(c, {}), /Mold in bathroom/);
  assert.match(R.boardHtml(c, {}), /\(20%\)/);
  assert.match(R.protestHtml(c, {}), /under protest/);
});

test("deadline entries", () => {
  const c = base(); R.set(c, { leaseKind: "fixed", leaseEnds: "2027-03-31" });
  assert.deepEqual(R.deadlineEntries(c).map(d => [d.id, d.due]), [["rin-effective", "2026-12-01"], ["rin-earliest", "2026-12-31"], ["rin-lease", "2027-03-31"]]);
  assert.deepEqual(R.deadlineEntries({}), []);
});
