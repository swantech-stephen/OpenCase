// To check (#1215): every field a reader filled in, until a person marks it right or fixes it.
const test = require("node:test");
const assert = require("node:assert");
const ToCheck = require("../modules/to-check");
const PayStubs = require("../modules/pay-stubs");
const RepairEstimates = require("../modules/repair-estimates");

function sample() {
  const c = {};
  PayStubs.add(c, { exhibitUid: "u1", readBy: "model", periodStart: "2026-03-01", periodEnd: "2026-03-14", payDate: "2026-03-20", gross: 120000, net: 95000, hoursRegular: 80 });
  RepairEstimates.add(c, { writer: "Ace Body Shop", date: "2026-04-02", subtotal: 100000, tax: 7000, total: 107000, totalQuote: "TOTAL $1,070.00", lines: [] }, { exhibitUid: "u2", cite: "Ex. 2", readBy: "text" });
  c.utilityBills = [{ id: "UB1", exhibitUid: "u3", readBy: "text", fields: { amountDue: 8800, dueDate: "2026-05-01", disconnectOn: "2026-05-15" }, quotes: { disconnectOn: "Service will be disconnected on 5/15/2026" } }];
  return c;
}

test("lists every field read, deadlines first, then amounts", () => {
  const c = sample();
  const xs = ToCheck.pending(c);
  assert.ok(xs.length >= 12);
  assert.equal(xs[0].weight, 2);
  assert.deepEqual(xs.filter(x => x.weight === 2).map(x => x.key).sort(), ["disconnectOn", "dueDate"]);
  const firstOther = xs.findIndex(x => x.weight === 0);
  assert.ok(xs.slice(0, firstOther).every(x => x.weight >= 1));
  const total = xs.find(x => x.kind === "estimate" && x.key === "total");
  assert.equal(total.shown, "$1,070.00");
  assert.equal(total.quote, "TOTAL $1,070.00");
  assert.equal(total.readBy, "text");
  assert.equal(xs.find(x => x.kind === "paystub" && x.key === "gross").readBy, "model");
  assert.deepEqual(ToCheck.counts(c), { toCheck: xs.length, deadlines: 2, amounts: xs.filter(x => x.weight === 1).length, checked: 0 });
});

test("marking right keeps it off the list until the value changes", () => {
  const c = sample();
  const id = "paystub:S1:gross";
  assert.ok(ToCheck.right(c, id).id);
  assert.ok(!ToCheck.pending(c).some(x => x.id === id));
  c.payStubs.stubs[0].gross = 130000;   // read again
  assert.ok(ToCheck.pending(c).some(x => x.id === id));
});

test("fixing changes the value in its area", () => {
  const c = sample();
  assert.match(ToCheck.fix(c, "estimate:RE1:total", "abc").error, /amount/);
  const r = ToCheck.fix(c, "estimate:RE1:total", "1,170.00", { by: "Ann" });
  assert.equal(r.value, 117000);
  assert.equal(c.repairEstimates[0].total, 117000);
  assert.equal(c.toCheck["estimate:RE1:total"].how, "fixed");
  assert.equal(c.toCheck["estimate:RE1:total"].was, 107000);
  assert.ok(!ToCheck.pending(c).some(x => x.id === "estimate:RE1:total"));
  assert.equal(ToCheck.fix(c, "utility:UB1:dueDate", "5/3/2026").value, "2026-05-03");
  assert.equal(c.utilityBills[0].fields.dueDate, "2026-05-03");
  assert.ok(ToCheck.fix(c, "nope:1:x", "1").error);
});

test("a record its area confirmed counts as checked", () => {
  const c = sample();
  PayStubs.confirm(c, "S1");
  assert.ok(!ToCheck.pending(c).some(x => x.kind === "paystub"));
  c.leaseTerms = { exhibitUid: "u4", readBy: "text", confirmed: false, terms: { rent: { value: 150000, quote: "Rent is $1,500.00" }, end: { value: "2027-01-31" } } };
  assert.ok(ToCheck.pending(c).some(x => x.id === "lease:lease:end" && x.weight === 2));
  assert.equal(ToCheck.fix(c, "lease:lease:rent", "1550").value, 155000);
  assert.equal(c.leaseTerms.terms.rent.value, 155000);
  assert.equal(c.leaseTerms.terms.rent.quote, "Rent is $1,500.00");
  c.leaseTerms.confirmed = true;
  assert.ok(!ToCheck.pending(c).some(x => x.kind === "lease"));
});

test("tax form boxes are checked one by one", () => {
  const c = { taxForms: [{ id: "TF1", form: "W-2", year: "2025", payer: "Acme", boxes: [{ box: "1", label: "Wages", amount: 5000000, quote: "1 Wages 50000.00" }], confirmed: false }] };
  const box = ToCheck.pending(c).find(x => x.key === "box:0");
  assert.equal(box.label, "Box 1 (Wages)");
  ToCheck.fix(c, box.id, "50,100");
  assert.equal(c.taxForms[0].boxes[0].amount, 5010000);
});

test("needles: the words to find on the page", () => {
  const item = ToCheck.pending(sample()).find(x => x.id === "utility:UB1:disconnectOn");
  const n = ToCheck.needles(item);
  assert.ok(n.includes("Service will be disconnected on 5/15/2026"));
  assert.ok(n.includes("5/15/2026"));
  const money = ToCheck.needles({ type: "money", value: 107000, quote: "" });
  assert.ok(money.includes("1,070.00"));
});
