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
  assert.deepEqual(ToCheck.counts(c), { toCheck: xs.length, disagree: 0, deadlines: 2, amounts: xs.filter(x => x.weight === 1).length, checked: 0 });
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

test("where the two readers disagree, the field comes first with the other reading (#1237)", () => {
  const c = sample();
  const stub = c.payStubs.stubs[0];
  // The text reader read gross 1,200.00 and the pay date 3/20; the model read 1,260.00 and 2026-03-20 (the same date)
  const fromText = { gross: 120000, payDate: "3/20/2026", employer: "ACME Farms" }, used = { gross: 126000, payDate: "2026-03-20", employer: "Acme Farms." };
  const alt = ToCheck.disagree("paystub", fromText, used);
  assert.deepEqual(alt, { gross: 120000 });
  stub.gross = 126000;
  ToCheck.setAlt(stub, alt, "text");
  const xs = ToCheck.pending(c);
  assert.equal(xs[0].id, "paystub:S1:gross");
  assert.equal(xs[0].weight, 3);
  assert.equal(xs[0].altShown, "$1,200.00");
  assert.equal(xs[0].altBy, "text");
  assert.equal(ToCheck.counts(c).disagree, 1);
  // Picking the other reading fixes the field to it
  assert.equal(ToCheck.fix(c, "paystub:S1:gross", "1200.00").value, 120000);
  assert.equal(stub.gross, 120000);
  assert.equal(ToCheck.counts(c).disagree, 0);
  // Clearing
  ToCheck.setAlt(stub, {});
  assert.equal(stub.alt, undefined);
});

test("disagreements in readings kept as fields or lease terms", () => {
  assert.deepEqual(ToCheck.disagree("utility", { fields: { amountDue: 8800, dueDate: "2026-05-01" } }, { fields: { amountDue: 8800, dueDate: "2026-05-11" } }), { dueDate: "2026-05-01" });
  assert.deepEqual(ToCheck.disagree("lease", { rent: { value: 120000 }, dueDay: { value: 1 } }, { rent: { value: 125000 }, dueDay: { value: "1" } }), { rent: 120000 });
  // A field only one reader filled is not a disagreement
  assert.deepEqual(ToCheck.disagree("notice", { fields: { amount: 500 } }, { fields: { deadline: "2026-06-01" } }), {});
  assert.deepEqual(ToCheck.disagree("nope", {}, {}), {});
});

test("only the rows of a statement that doesn't add up are on the list (#1226)", () => {
  const CaseDocs = require("../modules/case-documents");
  const Payments = require("../modules/payments");
  const c = {};
  CaseDocs.add(c, { name: "March.pdf", pages: [{ rawText: "Checking Account Statement 2026\nBeginning Balance $100.00\n03/02 Payroll Deposit 50.00\n03/05 Grocery 20.00\nEnding Balance $130.00" }] }, "exhibit");
  CaseDocs.add(c, { name: "April.pdf", pages: [{ rawText: "Checking Account Statement 2026\nBeginning Balance $130.00\n04/02 Payroll Deposit 50.00\n04/05 Grocery 20.00\nEnding Balance $100.00" }] }, "exhibit");
  const [mar, apr] = CaseDocs.exhibits(c);
  Payments.add(c, Payments.scanExhibits(CaseDocs.exhibits(c)));
  assert.strictEqual(c.payments.lines.length, 4);
  const rows = ToCheck.pending(c).filter(x => x.kind === "statementrow");
  assert.ok(rows.length > 0);
  assert.ok(rows.every(x => x.cite.startsWith(`${apr.id}, Pg`)), "only April, which is off");
  assert.ok(!rows.some(x => x.cite.startsWith(`${mar.id}, Pg`)));
  // Fixing the misread row makes April add up, and its rows leave the list
  const grocery = c.payments.lines.find(l => l.cite.startsWith(apr.id) && /Grocery/.test(l.description));
  ToCheck.fix(c, `statementrow:${grocery.id}:amount`, "80.00", { on: "2026-12-20" });
  assert.strictEqual(grocery.amount, 8000);
  assert.strictEqual(ToCheck.pending(c).filter(x => x.kind === "statementrow").length, 0);
});
