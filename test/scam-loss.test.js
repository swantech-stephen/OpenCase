const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/scam-loss");

test("payments: add in date order, totals, update and remove", () => {
  const c = {};
  S.addPayment(c, { date: "2026-12-15", amount: "500", method: "giftcard" });
  const w = S.addPayment(c, { date: "2026-12-10", amount: "2000", method: "wire", to: "First Bank" }).payment;
  assert.deepStrictEqual(S.read(c).payments.map(p => p.date), ["2026-12-10", "2026-12-15"]);
  assert.ok(!S.updatePayment(c, w.id, { recovered: "800" }).error);
  assert.deepStrictEqual(S.totals(c), { lost: 250000, recovered: 80000, outstanding: 170000, count: 2 });
  assert.ok(S.removePayment(c, w.id).ok);
  assert.ok(S.addPayment(c, { date: "2026-12-10", amount: "1" }).error);
  assert.ok(S.addPayment(c, { date: "2026-12-10", method: "barter" }).error);
});

test("windows: 2 business days for unauthorized electronic transfers, 60 days from the statement", () => {
  const c = {}; S.set(c, { discoveredOn: "2026-12-18" }); // a Friday
  const p = S.addPayment(c, { date: "2026-12-17", amount: "1200", method: "debit", unauthorized: "yes", statementOn: "2026-12-20" }).payment;
  const w = S.windows(c)[0];
  assert.strictEqual(w.fastBy, "2026-12-22");
  assert.strictEqual(w.disputeBy, "2027-02-18");
  assert.deepStrictEqual(S.deadlineEntries(c, { today: "2026-12-18" }).map(e => e.id), [`scam-fast-${p.id}`, `scam-dispute-${p.id}`]);
  S.updatePayment(c, p.id, { disputedOn: "2026-12-19" });
  assert.deepStrictEqual(S.deadlineEntries(c, { today: "2026-12-18" }), []);
});

test("warnings: per-method steps, authorized push payments, reports and recovery scams", () => {
  const c = {}; S.set(c, { kind: "investment" });
  S.addPayment(c, { date: "2026-12-01", amount: "300", method: "p2p", unauthorized: "no" });
  S.addPayment(c, { date: "2026-12-02", amount: "900", method: "crypto" });
  const w = S.warnings(c, { today: "2026-12-17" }).join(" ");
  assert.match(w, /Zelle, Venmo/);
  assert.match(w, /often treated as authorized/);
  assert.match(w, /ic3\.gov/);
  assert.match(w, /recovery scams/);
  assert.match(w, /enter the statement date/);
});

test("drafts", () => {
  const c = {}; S.set(c, { policeNumber: "26-1234", discoveredOn: "2026-12-16" });
  S.addPayment(c, { date: "2026-12-15", amount: "1200", method: "debit", unauthorized: "yes", ref: "TX99" });
  S.addPayment(c, { date: "2026-12-15", amount: "5000", method: "wire" });
  assert.match(S.disputeHtml(c), /did not make or authorize[\s\S]*26-1234/);
  assert.ok(S.disputeHtml(c).includes("TX99") && !S.disputeHtml(c).includes("$5,000.00"));
  assert.match(S.wireRecallHtml(c), /\$5,000\.00/);
  assert.match(S.reportSummaryHtml(c), /\$6,200\.00/);
});
