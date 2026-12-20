// Missing papers (#1228): how often papers come, the gaps, a late paper that isn't a gap, and the letter
const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/missing-papers");

const stubs = ["2026-01-09", "2026-01-23", "2026-02-06", "2026-03-09", "2026-03-20", "2026-04-03"].map((d, i) => ({ id: `S${i}`, payDate: d, employer: "Hollow Mills" }));
const bills = ["2026-01-05", "2026-02-05", "2026-04-02", "2026-04-29", "2026-06-05"].map((d, i) => ({ id: `UB${i}`, cite: `Exhibit ${i + 1}`, fields: { provider: "Prairie Electric", service: "electric", statementDate: d } }));

test("how often papers come, from the shortest gap", () => {
  assert.strictEqual(M.cadence(["2026-01-02", "2026-01-09", "2026-01-30"]), "weekly");
  assert.strictEqual(M.cadence(["2026-01-09", "2026-01-23", "2026-03-06"]), "biweekly");
  assert.strictEqual(M.cadence(["2026-01-05", "2026-02-05", "2026-05-05"]), "monthly");
  assert.strictEqual(M.cadence(["2026-01-15", "2026-04-15"]), "quarterly");
  assert.strictEqual(M.cadence(["2026-01-15"]), "");
});

test("a biweekly pay stub series: one gap, and a stub three days late fills its own period", () => {
  const [s] = M.all({ payStubs: { stubs } });
  assert.strictEqual(s.key, "paystub:pay-stubs-hollow-mills");
  assert.strictEqual(s.cadence, "biweekly");
  assert.strictEqual(s.periods.length, 7);
  assert.deepStrictEqual(s.gaps.map(g => g.key), ["2026-02-20"]);
  assert.strictEqual(s.periods.find(p => p.key === "2026-03-06").late, true);
});

test("a monthly bill series: a month with two bills lends one to the empty month next to it", () => {
  const [s] = M.all({ utilityBills: bills });
  assert.strictEqual(s.label, "Bills: Prairie Electric, electric");
  assert.strictEqual(s.cadence, "monthly");
  assert.deepStrictEqual(s.periods.map(p => p.key), ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"]);
  assert.deepStrictEqual(s.gaps.map(g => g.label), ["May 2026"]);
  assert.strictEqual(s.periods[2].late, true);
});

test("marking a period not missing, and setting how often by hand", () => {
  const data = { utilityBills: bills, loans: [{ id: "LN1", lender: "First Prairie Bank" }], loanStatements: [
    { id: "ST1", loanId: "LN1", fields: { statementDate: "2026-01-01" } }, { id: "ST2", loanId: "LN1", fields: { statementDate: "2026-03-01" } }] };
  M.setNotMissing(data, "utility:bills-prairie-electric-electric", "2026-05");
  let s = M.all(data).find(x => x.kind === "utility");
  assert.deepStrictEqual(s.gaps, []);
  assert.strictEqual(s.periods[4].notMissing, true);
  M.setNotMissing(data, "utility:bills-prairie-electric-electric", "2026-05", false);
  assert.strictEqual(M.all(data).find(x => x.kind === "utility").gaps.length, 1);
  // Two statements two months apart look quarterly; the person says monthly and February shows up missing
  let loan = M.all(data).find(x => x.kind === "loanstatement");
  assert.strictEqual(loan.label, "Loan statements: First Prairie Bank");
  assert.strictEqual(loan.cadence, "quarterly");
  assert.deepStrictEqual(M.setCadence(data, loan.key, "monthly"), { ok: true });
  loan = M.all(data).find(x => x.kind === "loanstatement");
  assert.strictEqual(loan.set, true);
  assert.deepStrictEqual(loan.gaps.map(g => g.label), ["February 2026"]);
  assert.ok(M.setCadence(data, loan.key, "yearly").error);
});

test("the request letter lists the missing periods and who it's to", () => {
  const [s] = M.all({ payStubs: { stubs } });
  const r = M.letterHtml(s, { name: "Jamie Rivera", today: "2026-05-01" });
  assert.strictEqual(r.title, "Request for missing pay stubs: Hollow Mills");
  assert.match(r.html, /Dear Hollow Mills:/);
  assert.match(r.html, /<li>Around Feb 20, 2026 \(Feb 13, 2026 to Feb 26, 2026\)<\/li>/);
  assert.match(r.html, /Jamie Rivera/);
  assert.ok(M.letterHtml({ gaps: [] }).error);
});
