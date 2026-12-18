// Rent-to-own agreement (#1032)
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../modules/rent-to-own");

test("agreement, payments and contacts validate", () => {
  const c = {};
  assert.match(R.set(c, { startOn: "June 1" }).error, /startOn should be YYYY-MM-DD/);
  assert.match(R.set(c, { frequency: "daily" }).error, /frequency is one of weekly, biweekly, monthly/);
  const t = R.set(c, { store: "RentCo", payment: "$30", count: "78", cashPrice: "900", shown: { cash: true, total: "yes", count: false } }).record;
  assert.deepEqual([t.payment, t.count, t.cashPrice, t.shown], [3000, 78, 90000, { cash: true, total: true, count: false, epo: false }]);
  assert.match(R.addPayment(c, { date: "2026-06-01" }).error, /amount paid or the fee/);
  assert.equal(R.addPayment(c, { date: "2026-06-01", amount: "30" }).item.id, "P1");
  assert.match(R.addContact(c, { date: "2026-06-01", kind: "mail" }).error, /kind is one of/);
  assert.equal(R.addContact(c, { date: "2026-06-02", kind: "visit" }).item.id, "C1");
  assert.match(R.remove(c, "P9").error, /No payment or contact P9/);
  assert.equal(R.remove(c, "C1").ok, true);
  assert.equal(R.read(c).contacts.length, 0);
});

test("cost, fees, disclosures, reinstatement and pressure", () => {
  const c = {}, today = "2026-12-18";
  R.set(c, { store: "RentCo", items: "Sofa", payment: "30", count: "78", cashPrice: "900", reinstateDays: "7", missedOn: "2026-12-15", shown: { cash: true, total: true } });
  R.addPayment(c, { date: "2026-06-01", amount: "30" });
  R.addPayment(c, { date: "2026-06-08", amount: "30", fee: "10" });
  R.addPayment(c, { date: "2026-06-15", amount: "30", fee: "3" });
  R.addContact(c, { date: "2026-12-16", kind: "threat", note: "said police" });
  const A = R.analysis(c, { today });
  assert.deepEqual([A.total, A.paid, A.made, A.left, A.ratio, A.missing, A.highFees, A.reinstateBy, A.reinstateOpen, A.pressure],
    [234000, 9000, 3, 75, 2.6, ["count", "epo"], ["P2"], "2026-12-22", true, ["C1"]]);
  const w = R.warnings(c, { today }).join("\n");
  for (const s of ["didn't show: number and amount of payments", "2.6 times", "P2: fees", "reinstate by December 22, 2026", "C1: threats", "Information, not legal advice."]) assert.ok(w.includes(s), s);
  assert.deepEqual(R.deadlineEntries(c, { today }).map(e => [e.id, e.due]), [["rto-reinstate", "2026-12-22"]]);
  assert.deepEqual(R.deadlineEntries(c, { today: "2026-12-23" }), []);
  R.set(c, { reinstateDays: "" });
  assert.match(R.warnings(c, { today }).join("\n"), /Find the number in the agreement/);
});

test("drafts", () => {
  const c = {};
  R.set(c, { store: "RentCo <TV>", items: "TV", payment: "20", count: "52", cashPrice: "400" });
  R.addPayment(c, { date: "2026-06-01", amount: "20", fee: "15" });
  R.addContact(c, { date: "2026-07-01", kind: "entry", note: "took the TV" });
  assert.match(R.epoHtml(c, { name: "Pat", today: "2026-12-18" }), /RentCo &lt;TV&gt;[\s\S]*early purchase price[\s\S]*Pat/);
  assert.match(R.feeHtml(c, { today: "2026-12-18" }), /June 1, 2026: \$15\.00/);
  const comp = R.complaintHtml(c, { today: "2026-12-18" });
  for (const s of ["did not show cash price", "2.6 times the $400.00", "fees of $15.00", "took the TV"]) assert.ok(comp.includes(s), s);
});
