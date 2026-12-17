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

test("bag claim items, totals, limits and the itemized claim (#945)", () => {
  const c = {};
  assert.match(A.addBagItem(c, {}).error, /What was the item/);
  assert.match(A.addBagItem(c, { label: "Suit", kind: "spa" }).error, /kind is one of/);
  assert.match(A.addBagItem(c, { label: "Suit", value: "lots" }).error, /amount in dollars/);
  A.set(c, { what: "bag-delayed", international: "yes", delayHours: 30, bagFee: "35", fileRef: "ATLDL12345" });
  A.addBagItem(c, { label: "Toiletries", value: "42.50", kind: "interim", receipt: true });
  const { item } = A.addBagItem(c, { label: "Suit <wool>", value: "300", kind: "interim" });
  assert.deepStrictEqual(A.bagTotals(c), { contents: 0, interim: 34250, bagFee: 3500, total: 37750, noReceipt: 1 });
  let w = A.warnings(c, { today: "2026-12-11" }).join("\n");
  assert.match(w, /1,519 Special Drawing Rights/);
  assert.match(w, /21 days after it should have/);
  assert.match(w, /1 item\(s\) without a receipt/);
  const html = A.bagClaimHtml(c, { date: "2026-12-11" });
  assert.match(html, /File reference: ATLDL12345/);
  assert.match(html, /Suit &lt;wool&gt;: \$300\.00 \(no receipt; estimate\)/);
  assert.match(html, /Refund of the checked bag fee: \$35\.00/);
  assert.match(html, /Total claimed: \$377\.50/);
  // bag back: no "treat it as lost"; a short delay owes no bag fee
  A.set(c, { bagReceivedOn: "2026-12-10", delayHours: 5 });
  w = A.warnings(c, { today: "2026-12-11" }).join("\n");
  assert.doesNotMatch(w, /21 days after it should have/);
  assert.strictEqual(A.bagTotals(c).bagFee, 0);
  assert.deepStrictEqual(A.removeBagItem(c, item.id), { removed: item.id });
  assert.match(A.removeBagItem(c, "I99").error, /No item/);
  A.set(c, { international: "no" });
  assert.match(A.warnings(c).join("\n"), /14 C\.F\.R\. part 254/);
});
