const test = require("node:test");
const assert = require("node:assert");
const E = require("../modules/event-refund");
const DeadlineRules = require("../modules/deadline-rules");

test("event refund: validation and warnings", () => {
  const c = {};
  assert.ok(E.set(c, { eventOn: "Friday" }).error);
  assert.ok(E.set(c, { change: "rained" }).error);
  assert.ok(E.addRequest(c, { said: "" }).error);
  E.set(c, { event: "Big Show", seller: "TixNow", change: "postponed", price: "240", fees: "48.60" });
  let w = E.warnings(c, { today: "2027-03-01" }).join(" ");
  assert.match(w, /set time after the announcement/); assert.match(w, /enter the date of the statement/); assert.match(w, /Information, not legal advice\.$/);
  E.set(c, { change: "cancelled", offered: "credit", windowEnds: "2027-03-10", statementOn: "2027-02-15", refunded: "240", sellerKind: "resale" });
  w = E.warnings(c, { today: "2027-03-01" }).join(" ");
  assert.match(w, /closes 2027-03-10/); assert.match(w, /don't usually have to accept a credit/); assert.match(w, /accepting may give up/);
  assert.match(w, /Fees of \$48\.60 weren't refunded/); assert.match(w, /resale site's guarantee/); assert.match(w, /by 2027-04-16/);
  E.set(c, { paidBy: "debit" });
  assert.match(E.warnings(c, { today: "2027-03-01" }).join(" "), /debit card/);
});

test("event refund: drafts and deadlines", () => {
  const c = {};
  E.set(c, { event: "Big Show", venue: "City Arena", eventOn: "2027-04-02", seller: "TixNow", orderNumber: "A-55", price: "240", fees: "48.60", change: "cancelled", changedOn: "2027-02-20", offered: "credit", windowEnds: "2027-03-22", statementOn: "2027-02-15" });
  E.addRequest(c, { on: "2027-02-21", how: "form", said: "Asked for a refund; offered a credit only" });
  assert.strictEqual(E.analysis(c).paid, 28860);
  assert.match(E.refundHtml(c, { name: "Sam", today: "2027-02-22" }), /full refund of \$288\.60, including fees, to my original payment method, not a credit/);
  const d = E.disputeHtml(c, { name: "Sam", today: "2027-03-01" });
  assert.match(d, /Big Show at City Arena on April 2, 2027/); assert.match(d, /web form\): Asked for a refund/);
  assert.match(E.complaintHtml(c), /They offered: a credit or voucher only/);
  const ids = DeadlineRules.list(c, { now: "2027-02-22" }).filter(e => e.kind === "event-refund").map(e => [e.id, e.due]).sort();
  assert.deepStrictEqual(ids, [["evt-dispute", "2027-04-16"], ["evt-window", "2027-03-22"]]);
  E.set(c, { offered: "cash", refunded: "288.60" });
  assert.strictEqual(E.deadlineEntries(c).length, 0);
  assert.ok(E.removeRequest(c, "R1").removed);
});

test("event refund: a case kind", () => {
  const k = require("../modules/case-kinds").KINDS.find(x => x.id === "event-refund");
  assert.ok(k && k.open === "openEventRefund" && k.data === "eventRefund");
});
