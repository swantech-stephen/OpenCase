const test = require("node:test");
const assert = require("node:assert");
const A = require("../modules/airline-refund");

test("canceled flight without the alternative: refund likely, due 7 business days after asking (card)", () => {
  const c = {};
  assert.ok(!A.set(c, { what: "cancel", acceptedAlt: "no", paidBy: "card", refundAskedOn: "2026-12-03", fare: "412" }).error);
  assert.strictEqual(A.refundOwed(c), "likely");
  assert.strictEqual(A.dates(c).refundBy, "2026-12-14");
  A.set(c, { paidBy: "cash" });
  assert.strictEqual(A.dates(c).refundBy, "2026-12-23");
  A.set(c, { acceptedAlt: "yes" });
  assert.strictEqual(A.refundOwed(c), "no");
});

test("bumping: 200% or 400% of the fare by hours late", () => {
  const c = {}; A.set(c, { what: "denied", delayHours: 1.5, fare: "200" });
  assert.strictEqual(A.bumpPercent(c), 200);
  A.set(c, { delayHours: 3 });
  assert.strictEqual(A.bumpPercent(c), 400);
  A.set(c, { international: "yes" });
  assert.strictEqual(A.bumpPercent(c), 200);
  A.set(c, { delayHours: 0.5 });
  assert.strictEqual(A.bumpPercent(c), 0);
  A.set(c, { delayHours: 3 });
  assert.match(A.refundHtml(c), /200% of my one-way fare \(\$400\.00\)/);
});

test("bags: international claim window and the bag fee", () => {
  const c = {}; A.set(c, { what: "bag-damaged", international: "yes", bagReceivedOn: "2026-12-10" });
  assert.strictEqual(A.dates(c).bagClaimBy, "2026-12-17");
  A.set(c, { what: "bag-delayed", delayHours: 20, international: "no" });
  assert.strictEqual(A.refundOwed(c), "bag-fee");
  assert.match(A.warnings(c).join(" "), /contract of carriage/);
});

test("late refund points to DOT and a card dispute; deadlines; validation", () => {
  const c = {}; A.set(c, { airline: "SkyCo", what: "change", paidBy: "card", refundAskedOn: "2026-12-01" });
  const w = A.warnings(c, { today: "2026-12-17" }).join(" ");
  assert.match(w, /Department of Transportation/);
  assert.match(w, /chargeback/);
  assert.match(A.complaintHtml(c), /SkyCo/);
  assert.deepStrictEqual(A.deadlineEntries(c, { today: "2026-12-01" }).map(e => e.id), ["air-refund"]);
  assert.ok(A.set(c, { what: "lost" }).error);
  assert.ok(A.set(c, { fare: "x" }).error);
});
