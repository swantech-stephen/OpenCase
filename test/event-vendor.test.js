const test = require("node:test");
const assert = require("node:assert");
const V = require("../modules/event-vendor");
const DeadlineRules = require("../modules/deadline-rules");

test("contract, payments, validation and the refund to ask for", () => {
  const c = {};
  assert.ok(V.set(c, { eventOn: "June" }).error);
  assert.ok(V.set(c, { service: "clown" }).error);
  assert.ok(V.set(c, { problem: "bored" }).error);
  assert.ok(V.set(c, { responseDays: "0" }).error);
  assert.ok(V.addPayment(c, { amount: "" }).error);
  assert.ok(V.addPayment(c, { amount: "10", method: "gold" }).error);
  V.set(c, { vendor: "Snap Studio", service: "photo", eventOn: "2027-06-12", problem: "noshow", state: "ca" });
  assert.strictEqual(V.addPayment(c, { amount: "1,500", on: "2026-09-01", method: "card" }).payment.id, "P1");
  V.addPayment(c, { amount: "500", on: "2027-05-01", method: "app" });
  let A = V.analysis(c);
  assert.deepStrictEqual([A.paid, A.ask, A.byCard, A.unprotected], [200000, 200000, 150000, 50000]);
  V.set(c, { problem: "partial", valueDelivered: "300", refunded: "200" });
  assert.strictEqual(V.analysis(c).ask, 150000);
  V.set(c, { problem: "mine", vendorKeeps: "1000" });
  assert.strictEqual(V.analysis(c).ask, 80000);
  const w = V.warnings(c).join(" ");
  assert.match(w, /word for word/); assert.match(w, /rebooked/); assert.match(w, /\$1,500\.00 by card/); assert.match(w, /\$500\.00 was paid by app/); assert.match(w, /Information, not legal advice\.$/);
  assert.ok(V.removePayment(c, "P9").error);
  V.removePayment(c, "P2");
  assert.strictEqual(V.analysis(c).unprotected, 0);
});

test("drafts and the response deadline", () => {
  const c = {};
  V.set(c, { vendor: "Barn <Venue>", service: "venue", eventOn: "2027-06-12", problem: "cancelled", cancelClause: "Deposit is non-refundable.", state: "TX", demandSentOn: "2027-06-20", responseDays: "10" });
  V.addPayment(c, { amount: "4000", on: "2026-08-01", method: "card" });
  V.attachDocs(c, ["u1", "u1"]);
  assert.deepStrictEqual(V.read(c).docs, ["u1"]);
  const dem = V.demandHtml(c, { today: "2027-06-20", label: () => "Ex. 1 contract" });
  assert.match(dem, /Barn &lt;Venue&gt;/); assert.match(dem, /non-refundable/); assert.match(dem, /\$4,000\.00 by June 30, 2027/); assert.match(dem, /Ex\. 1 contract/);
  assert.match(V.cardHtml(c, {}), /not provided/);
  assert.match(V.complaintHtml(c, {}), /TX Attorney General/);
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "event-vendor").map(e => [e.id, e.due]), [["evt-respond", "2027-06-30"]]);
  assert.match(V.warnings(c, { today: "2027-07-01" }).join(" "), /didn't answer by 2027-06-30/);
  V.set(c, { answer: "We'll refund half" });
  assert.strictEqual(V.deadlineEntries(c).length, 0);
});
