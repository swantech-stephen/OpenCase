// Remove PMI on a mortgage (#1009)
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../modules/pmi-removal");

const base = () => { const c = {}; P.set(c, { servicer: "Home Loans", originalValue: "400000", originalBalance: "360000", rate: "6", termMonths: "360", closedOn: "2020-01-15", pmiMonthly: "150" }); return c; };

test("set validates", () => {
  const c = {};
  assert.match(P.set(c, { rate: "abc" }).error, /percent/);
  assert.match(P.set(c, { termMonths: "5" }).error, /months/);
  assert.match(P.set(c, { late30: "-1" }).error, /count/);
  assert.match(P.set(c, { loanType: "va" }).error, /conventional/);
  assert.match(P.set(c, { closedOn: "2020" }).error, /YYYY-MM-DD/);
  assert.equal(P.set(c, { rate: "6.5%" }).record.rate, 6.5);
});

test("schedule: payment and the 80, 78 and midpoint dates", () => {
  const c = base(), A = P.analysis(c, { today: "2026-12-18" });
  assert.equal(A.pay, 215838);
  assert.deepEqual([A.requestOn, A.autoOn, A.midOn, A.endBy], ["2027-06-01", "2028-08-01", "2035-01-01", "2028-08-01"]);
  assert.equal(A.canRequest, false);
  P.set(c, { currentBalance: "318000" });
  assert.equal(P.analysis(c, { today: "2026-12-18" }).canRequest, true);
  P.set(c, { late30: "1" });
  assert.equal(P.analysis(c, { today: "2026-12-18" }).canRequest, false);
  assert.match(P.warnings(c, { today: "2026-12-18" }).join(" "), /good payment history/);
});

test("PMI paid after it should have ended, refund deadline, FHA note", () => {
  const c = base();
  let A = P.analysis(c, { today: "2029-02-15" });
  assert.deepEqual([A.overMonths, A.overpaid], [6, 90000]);
  P.set(c, { endedOn: "2028-12-10" });
  A = P.analysis(c, { today: "2029-02-15" });
  assert.deepEqual([A.overMonths, A.refundBy], [4, "2029-01-24"]);
  assert.deepEqual(P.deadlineEntries(c).map(e => e.id), ["pmr-refund"]);
  P.set(c, { loanType: "fha" });
  assert.equal(P.analysis(c, { today: "2029-02-15" }).overpaid, 0);
  assert.match(P.warnings(c).join(" "), /FHA/);
});

test("drafts, deadlines and the disclaimer", () => {
  const c = base();
  assert.deepEqual(P.deadlineEntries(c).map(e => [e.id, e.due]), [["pmr-request", "2027-06-01"], ["pmr-auto", "2028-08-01"]]);
  P.set(c, { requestedOn: "2027-07-01" });
  assert.deepEqual(P.deadlineEntries(c).map(e => e.id), ["pmr-auto"]);
  assert.match(P.warnings(c).at(-1), /^Information, not legal advice\.$/);
  for (const h of [P.requestHtml(c, { name: "Pat" }), P.followupHtml(c, { name: "Pat" }), P.cfpbHtml(c, { name: "Pat" })]) assert.match(h, /Home Loans|Homeowners Protection Act/);
  assert.match(P.requestHtml(c), /4902\(a\)/);
});
