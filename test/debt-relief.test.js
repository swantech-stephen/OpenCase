// Debt relief company fees (#1022)
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../modules/debt-relief");

test("set, addDebt and addFee validate", () => {
  const c = {};
  assert.match(D.set(c, { kind: "loan" }).error, /kind is settlement or repair/);
  assert.match(D.set(c, { signedOn: "1/2/2026" }).error, /YYYY-MM-DD/);
  assert.equal(D.set(c, { company: "Relief Co", feePct: "25%", balance: "$1,200" }).error, undefined);
  assert.deepEqual([D.read(c).feePct, D.read(c).balance], [25, 120000]);
  assert.match(D.addDebt(c, {}).error, /creditor/);
  const d = D.addDebt(c, { creditor: "Bank A", enrolled: "4000" }).item;
  assert.deepEqual([d.id, d.enrolled, d.status], ["D1", 400000, "enrolled"]);
  assert.match(D.updateDebt(c, "D1", { status: "paid" }).error, /status is one of/);
  assert.match(D.updateDebt(c, "D9", {}).error, /No debt/);
  assert.match(D.addFee(c, { date: "2026-01-01" }).error, /amount/);
  assert.equal(D.addFee(c, { date: "2026-01-01", amount: "100", debt: "D1" }).item.id, "F1");
  assert.equal(D.remove(c, "F1").ok, true);
  assert.equal(D.remove(c, "D1").ok, true);
});

test("settlement: early fees, fees above contract, suits and held funds", () => {
  const c = {};
  D.set(c, { company: "Relief Co", kind: "settlement", signedOn: "2026-01-01", feePct: "20", canceledOn: "2026-11-02", balance: "900", accountHolder: "Escrow Bank" });
  D.addDebt(c, { creditor: "Bank A", enrolled: "1000", status: "settled", settledOn: "2026-05-01", settledFor: "500" });
  D.addDebt(c, { creditor: "Bank B", enrolled: "3000", status: "sued", suedOn: "2026-06-01" });
  D.addFee(c, { date: "2026-03-01", amount: "150", debt: "D1" });
  D.addFee(c, { date: "2026-06-01", amount: "150", debt: "D1" });
  D.addFee(c, { date: "2026-04-01", amount: "350" });
  const A = D.analysis(c, { today: "2026-12-18" });
  assert.deepEqual([A.early, A.earlyTotal, A.total, A.overContract, A.sued], [["F1", "F3"], 50000, 65000, ["D1"], ["D2"]]);
  assert.equal(A.releaseBy, "2026-11-11");
  assert.equal(A.fundsHeld, true);
  assert.equal(D.analysis(c, { today: "2026-11-05" }).fundsHeld, false);
  const w = D.warnings(c, { today: "2026-12-18" }).join(" ");
  assert.match(w, /F1, F3: fees taken before the debt they're for was settled \(\$500\.00\)/);
  assert.match(w, /above the 20%/);
  assert.match(w, /Answer the lawsuit/);
  assert.match(w, /\$900\.00 in your dedicated account/);
  assert.match(w, /Information, not legal advice\.$/);
  assert.deepEqual(D.deadlineEntries(c).map(e => [e.id, e.due]), [["drf-release", "2026-11-11"]]);
});

test("credit repair: fees before the work and the cancel window", () => {
  const c = {};
  D.set(c, { company: "Fix It Credit", kind: "repair", signedOn: "2026-12-14" });
  D.addFee(c, { date: "2026-12-15", amount: "99" });
  const A = D.analysis(c, { today: "2026-12-16" });
  assert.deepEqual([A.early, A.cancelBy], [["F1"], "2026-12-17"]);
  const w = D.warnings(c, { today: "2026-12-16" }).join(" ");
  assert.match(w, /before the credit repair work was done/);
  assert.match(w, /cancel a credit repair contract for any reason until/);
  assert.ok(D.deadlineEntries(c, { today: "2026-12-16" }).some(e => e.id === "drf-cancel"));
});

test("drafts name the company, fees and debts", () => {
  const c = {};
  D.set(c, { company: "Relief <Co>", kind: "settlement", canceledOn: "2026-11-02", balance: "900", accountHolder: "Escrow Bank" });
  D.addDebt(c, { creditor: "Bank A", enrolled: "1000" });
  D.addFee(c, { date: "2026-03-01", amount: "150", debt: "D1" });
  const h = D.cancelHtml(c, { name: "Pat" });
  assert.match(h, /Relief &lt;Co&gt;/);
  assert.match(h, /\$150\.00/);
  assert.match(D.releaseHtml(c, { name: "Pat" }), /\$900\.00/);
  assert.match(D.complaintHtml(c, { name: "Pat" }), /fees taken before the debts were settled/);
});
