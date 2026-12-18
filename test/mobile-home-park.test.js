// Mobile home park (#999)
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../modules/mobile-home-park");

const base = () => { const c = {}; M.set(c, { park: "Pine Acres", lot: "14", manager: "Dana Cole", rent: "600", noticeDays: "90", state: "Florida" }); return c; };

test("set and add validate input", () => {
  const c = base();
  assert.equal(M.read(c).rent, 60000);
  assert.match(M.set(c, { leaseKind: "weekly" }).error, /fixed, monthly, none, unsure/);
  assert.match(M.set(c, { noticeDays: "x" }).error, /whole number/);
  assert.match(M.addNotice(c, { kind: "letter", receivedOn: "2026-11-01" }).error, /kind is one of/);
  assert.match(M.addNotice(c, { kind: "rent", receivedOn: "" }).error, /receivedOn/);
  assert.match(M.addBill(c, { month: "2026-13-01", charged: "5" }).error, /YYYY-MM/);
  assert.match(M.addBill(c, { month: "2026-10" }).error, /charged/);
  assert.match(M.addProblem(c, { what: "" }).error, /Describe/);
  assert.match(M.remove(c, "Z1").error, /No item/);
});

test("analysis: short notice, rent raise, utility markup, long-open repairs, eviction", () => {
  const c = base();
  M.addNotice(c, { kind: "rent", receivedOn: "2026-11-01", effectiveOn: "2027-01-01", amount: "675" });
  M.addNotice(c, { kind: "rule", receivedOn: "2026-08-01", effectiveOn: "2026-12-01" });
  M.addBill(c, { month: "2026-10", charged: "80", basis: "55" });
  M.addBill(c, { month: "2026-09", charged: "50", basis: "55" });
  M.addProblem(c, { what: "Potholes", reportedOn: "2026-09-01" });
  M.addProblem(c, { what: "Light out", reportedOn: "2026-11-05" });
  let A = M.analysis(c, { today: "2026-11-10" });
  assert.deepEqual(A.short, ["N1"]);
  assert.equal(A.raise, 7500); assert.equal(A.raisePct, 12.5);
  assert.deepEqual(A.over, ["U1"]); assert.equal(A.overTotal, 2500);
  assert.deepEqual(A.longOpen, ["P1"]); assert.deepEqual(A.open, ["P1", "P2"]);
  assert.equal(M.read(c).bills[0].month, "2026-09");
  M.updateProblem(c, "P1", { fixedOn: "2026-11-09" });
  M.addNotice(c, { kind: "eviction", receivedOn: "2026-11-08", effectiveOn: "2027-02-08" });
  A = M.analysis(c, { today: "2026-11-10" });
  assert.deepEqual(A.longOpen, []); assert.equal(A.eviction.length, 1);
  const w = M.warnings(c, { today: "2026-11-10" }).join("\n");
  assert.match(w, /sooner than the 90 days/); assert.match(w, /\$75\.00 a month \(12\.5%\)/); assert.match(w, /\$25\.00 more/); assert.match(w, /Eviction notices/);
  assert.equal(M.warnings({}).at(-1), "Information, not legal advice.");
});

test("drafts", () => {
  const c = base();
  M.addNotice(c, { kind: "rent", receivedOn: "2026-11-01", effectiveOn: "2027-01-01", amount: "675", what: "<script>" });
  M.addBill(c, { month: "2026-10", charged: "80", basis: "55" });
  M.addProblem(c, { what: "Sewer backs up", reportedOn: "2026-09-01" });
  const o = M.objectionHtml(c, { name: "Pat", today: "2026-11-10" });
  assert.match(o, /To: Dana Cole/); assert.match(o, /90 days' notice/); assert.match(o, /January 30, 2027/); assert.match(o, /&lt;script&gt;/); assert.doesNotMatch(o, /<script>/);
  assert.match(M.repairHtml(c, {}), /Sewer backs up/);
  assert.match(M.recordsHtml(c, {}), /2026-10/);
  const a = M.agencyHtml(c, { today: "2026-11-10" });
  assert.match(a, /short notice/); assert.match(a, /\$25\.00 over 1 month/); assert.match(a, /Unrepaired: Sewer/);
});

test("deadline entries", () => {
  const c = base(); M.set(c, { leaseKind: "fixed", leaseEnds: "2027-06-30" });
  M.addNotice(c, { kind: "rent", receivedOn: "2026-11-01", effectiveOn: "2027-01-01" });
  M.addNotice(c, { kind: "other", receivedOn: "2026-11-02" });
  assert.deepEqual(M.deadlineEntries(c).map(d => [d.id, d.due]), [["mhp-N1", "2027-01-01"], ["mhp-lease", "2027-06-30"]]);
});
