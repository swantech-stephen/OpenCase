// Tax forms received (#1200): reading a W-2, a 1099-NEC with both IDs on one line and a 1098 by pattern; ID numbers
// kept as their last 4 everywhere; the model's boxes kept only where the quote is on the page; duplicates; confirm and
// the year's totals in the tax-time packet.
const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/tax-forms");
const P = require("../modules/tax-packet");

const W2 = `Form W-2 Wage and Tax Statement 2025
a Employee's social security number 123-45-1111
b Employer identification number (EIN) 12-3452222
c Employer's name, address, and ZIP code
Acme Farms LLC
100 County Road 5
e Employee's first name and initial Last name
Jordan Sample
1 Wages, tips, other compensation 38,450.00
2 Federal income tax withheld 3,120.55
3 Social security wages 38,450.00
4 Social security tax withheld 2,383.90
16 State wages, tips, etc. 38,450.00 17 State income tax 1,540.00`;
const NEC = `PAYER'S name, street address, city or town
Valley Grain Co-op
PAYER'S TIN 98-7654321   RECIPIENT'S TIN ***-**-6789
RECIPIENT'S name
Jordan Sample
Form 1099-NEC  For calendar year 2025
1 Nonemployee compensation
$ 4,200.00`;
const M1098 = `Form 1098 Mortgage Interest Statement 2025
RECIPIENT'S/LENDER'S name: First Valley Bank
PAYER'S/BORROWER'S name: Jordan Sample
1 Mortgage interest received from payer(s)/borrower(s) $6,812.40
10 Other: Real estate taxes paid 2,140.00`;
const pg = (text, cite = "Exhibit 1, Pg 1") => [{ text, cite }];

test("a W-2 by pattern: sender, recipient, last 4 of each ID, the boxes", () => {
  const r = T.readText(pg(W2));
  assert.deepStrictEqual([r.form, r.year, r.payer, r.recipient, r.payerId4, r.recipientId4], ["W-2", "2025", "Acme Farms LLC", "Jordan Sample", "2222", "1111"]);
  assert.deepStrictEqual(r.boxes.map(b => [b.box, b.amount]), [["1", 3845000], ["2", 312055], ["3", 3845000], ["4", 238390], ["16", 3845000], ["17", 154000]]);
  assert.strictEqual(r.quotes.payer.quote, "c Employer's name, address, and ZIP code Acme Farms LLC");
  assert.ok(!JSON.stringify(r).includes("123-45-1111") && !JSON.stringify(r).includes("3452222"), "no full ID number anywhere");
});

test("a 1099-NEC with both IDs on one line and the amount on the next line; a 1098", () => {
  const r = T.readText(pg(NEC));
  assert.deepStrictEqual([r.form, r.year, r.payer, r.recipient, r.payerId4, r.recipientId4], ["1099-NEC", "2025", "Valley Grain Co-op", "Jordan Sample", "4321", "6789"]);
  assert.deepStrictEqual(r.boxes.map(b => [b.box, b.amount, b.quote]), [["1", 420000, "1 Nonemployee compensation $ 4,200.00"]]);
  const m = T.readText(pg(M1098));
  assert.deepStrictEqual([m.form, m.payer, m.recipient], ["1098", "First Valley Bank", "Jordan Sample"]);
  assert.deepStrictEqual(m.boxes.map(b => [b.box, b.amount]), [["1", 681240], ["10", 214000]]);
  assert.strictEqual(T.readText(pg("Dear customer, thank you for banking with us.")).form, "");
});

test("redact keeps the last 4; the model's boxes are kept only where the quote is on the page", () => {
  assert.strictEqual(T.redact("SSN 123-45-6789 EIN 12-3456789 and 123456789"), "SSN ***-**-6789 EIN **-***6789 and ***-**-6789");
  const got = T.fromModel({ form: "W-2", year: "2025", payer: { name: "Acme Farms LLC", quote: "Acme Farms LLC", page: 1 }, recipient: { name: "Jordan Sample", quote: "Someone Else", page: 1 },
    boxes: [{ box: "1", amount: "38,450.00", quote: "1 Wages, tips, other compensation 38,450.00", page: 1 }, { box: "2", amount: "9,999.00", quote: "2 Federal income tax withheld 9,999.00", page: 1 },
      { box: "Box 4", amount: "2383.90", quote: "Social security tax withheld 2,383.90", page: 3 }] }, pg(W2));
  assert.deepStrictEqual([got.payer, got.recipient], ["Acme Farms LLC", ""]);
  assert.deepStrictEqual(got.boxes.map(b => [b.box, b.amount, b.label]), [["1", 3845000, "Wages, tips, other compensation"], ["4", 238390, "Social security tax withheld"]]);
  assert.strictEqual(T.fromModel({ form: "other", boxes: [] }, pg(W2)).form, "");
});

test("add, a duplicate, fix a box, confirm, and the year in the tax-time packet", () => {
  const c = {};
  const a = T.add(c, T.readText(pg(W2)), { exhibitUid: "u1", cite: "Exhibit 1", today: "2026-02-01" });
  assert.strictEqual(a.form.id, "TF1");
  assert.strictEqual(T.add(c, T.readText(pg(W2)), { exhibitUid: "u1" }).form.id, "TF1", "reading the same exhibit again reads it in place");
  const b = T.add(c, T.readText(pg(W2, "Exhibit 2, Pg 1")), { exhibitUid: "u2", cite: "Exhibit 2" });
  assert.deepStrictEqual(b.duplicateOf, ["TF1"]);
  T.remove(c, "TF2");
  const n = T.add(c, T.readText(pg(NEC)), { exhibitUid: "u3", cite: "Exhibit 3" }).form.id;
  assert.match(T.setBox(c, n, -1, { box: "1", amount: "1" }).error, /already listed/);
  T.setBox(c, n, 0, { amount: "4,250.00" });
  T.setBox(c, n, -1, { box: "4", amount: "100" });
  assert.strictEqual(T.get(c, n).boxes[1].label, "Federal income tax withheld");
  assert.match(T.setField(c, n, "year", "twenty").error, /Give the year/);
  T.setField(c, n, "recipientId4", "123-45-9876");
  assert.strictEqual(T.get(c, n).recipientId4, "9876");
  assert.ok(T.confirm(c, "TF1", { today: "2026-02-02" }).form.confirmed);
  assert.match(T.setBox(c, "TF1", 0, { amount: "1" }).error, /Undo the confirmation/);
  let p = P.build(c, "2025");
  assert.deepStrictEqual(p.forms.byForm.map(o => [o.form, o.count]), [["W-2", 1]]);
  assert.ok(p.missing.some(m => /1 tax form was read but not checked/.test(m)));
  T.confirm(c, n);
  p = P.build(c, "2025");
  assert.deepStrictEqual(p.forms.byForm.map(o => [o.form, o.boxes.map(b => [b.box, b.total])]), [["W-2", [["1", 3845000], ["2", 312055], ["3", 3845000], ["4", 238390], ["16", 3845000], ["17", 154000]]], ["1099-NEC", [["1", 425000], ["4", 10000]]]]);
  assert.ok(p.files.some(f => f.name === "tax-forms-2025.csv" && /1099-NEC,2025,Valley Grain Co-op,ends 4321,Jordan Sample,1,Nonemployee compensation,4250.00/.test(f.text)));
  assert.match(P.coverHtml(p), /Tax forms received.*1099-NEC × 1/s);
  assert.match(P.summaryText(p), /2 tax forms received/);
  assert.ok(P.years(c).includes("2025"));
});
