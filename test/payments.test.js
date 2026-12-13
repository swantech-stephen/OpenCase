const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/payments");
const D = require("../modules/damages");

const STATEMENT = `FIRST LOCAL BANK  Statement period March 1, 2026 - April 30, 2026
Beginning balance 2,000.00
03/02 ACME ROOFING PAYMENT TO  -1,250.00  750.00
03/04 ACME ROOFING PAYMENT TO  -1,250.00  -500.00
03/10 PAYROLL DEPOSIT  1,800.00  1,300.00
04/12 CITY WATER BILL PAY  -82.15  1,217.85
Ending balance 1,217.85`;
const INVOICE = `INVOICE
Acme Roofing LLC
Date: 02/27/2026
Roof repair labor and materials
Total due: $1,250.00`;
const INVOICE2 = `INVOICE
Hilltop Gutters
Date: 2026-04-01
Total: $400.00`;

test("reads statement lines, invoice totals and CSV exports, each with its citation", () => {
  const found = P.scanExhibits([{ id: "Exhibit 4", pages: [{ rawText: STATEMENT }] }, { id: "Exhibit 5", pages: [{ rawText: INVOICE }, { rawText: INVOICE2 }] }]);
  assert.deepEqual(found.map(f => [f.date, f.amount, f.kind, f.cite]), [
    ["2026-03-02", 125000, "payment", "Exhibit 4, Pg 1"], ["2026-03-04", 125000, "payment", "Exhibit 4, Pg 1"],
    ["2026-03-10", 180000, "deposit", "Exhibit 4, Pg 1"], ["2026-04-12", 8215, "payment", "Exhibit 4, Pg 1"],
    ["2026-02-27", 125000, "invoice", "Exhibit 5, Pg 1"], ["2026-04-01", 40000, "invoice", "Exhibit 5, Pg 2"]
  ]);
  const csv = P.parseCsv('Date,Description,Debit,Credit\n06/05/2026,"Home Depot, #12",45.10,\n06/09/2026,Refund,,10.00\n', "#[Exhibit 6]");
  assert.deepEqual(csv.lines.map(l => [l.date, l.description, l.amount, l.kind, l.cite]), [
    ["2026-06-05", "Home Depot, #12", 4510, "payment", "Exhibit 6"], ["2026-06-09", "Refund", 1000, "deposit", "Exhibit 6"]]);
  assert.match(P.parseCsv("Foo,Bar\n1,2", "Exhibit 6").error, /Couldn't find/);
});

test("the trail, its flags, and sending lines to Damages without duplicates", () => {
  const c = {};
  const found = P.scanExhibits([{ id: "Exhibit 4", pages: [{ rawText: STATEMENT }] }, { id: "Exhibit 5", pages: [{ rawText: INVOICE }, { rawText: INVOICE2 }] }]);
  assert.equal(P.add(c, found).length, 6);
  assert.equal(P.add(c, found).length, 0, "the same lines aren't added twice");
  const t = P.trail(c);
  assert.equal(t[0].kind, "invoice");
  assert.equal(t[t.length - 1].paidSoFar, 125000 * 2 + 8215);
  const f = P.flags(c).map(x => x.text).join("\n");
  assert.match(f, /Invoice for \$400\.00 \(Exhibit 5, Pg 2\) has no matching payment/);
  assert.doesNotMatch(f, /Invoice for \$1,250\.00/);
  assert.match(f, /Possible double payment/, f);
  const roof = c.payments.lines.filter(l => l.kind === "payment" && /ROOFING/.test(l.description)).slice(0, 1).map(l => l.id);
  assert.equal(P.toDamages(c, roof, "Repair and replacement").length, 1);
  assert.equal(P.toDamages(c, roof).length, 0);
  assert.deepEqual(D.kept(c).map(l => [l.category, l.amount, l.cite]), [["Repair and replacement", 125000, "Exhibit 4, Pg 1"]]);
});
