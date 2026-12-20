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

test("dates in the usual written forms become ISO dates; anything else is left blank", () => {
  assert.equal(P.isoDate("2026-3-4"), "2026-03-04");
  assert.equal(P.isoDate("3/4/26"), "2026-03-04");
  assert.equal(P.isoDate("03.04.2026"), "2026-03-04");
  assert.equal(P.isoDate("Mar 4, 2026"), "2026-03-04");
  assert.equal(P.isoDate("September 14 2026"), "2026-09-14");
  assert.equal(P.isoDate("Smarch 4, 2026"), "");
  assert.equal(P.isoDate("yesterday"), "");
  assert.equal(P.isoDate(null), "");
});

test("a page is a statement unless it says invoice or receipt", () => {
  assert.equal(P.documentKind("INVOICE #22\nTotal $5.00"), "invoice");
  assert.equal(P.documentKind("Statement of account\nInvoice 22 paid"), "statement");
  assert.equal(P.documentKind("Thank you! RECEIPT"), "receipt");
  assert.equal(P.documentKind("Checking account activity"), "statement");
});

test("statement lines skip balances and fill in the year; refunds shown negative stay paid out", () => {
  const lines = P.statementLines("Statement 2025\nBeginning balance 100.00\n12/30 REFUND FROM STORE (20.00)\n12/31 ZELLE FROM ANN 50.00\n");
  assert.deepEqual(lines.map(l => [l.date, l.amount, l.kind]), [["2025-12-30", 2000, "payment"], ["2025-12-31", 5000, "deposit"]]);
  assert.deepEqual(P.statementLines("no dates here 10.00"), []);
});

test("an invoice's total is the largest total on it, and a page with no total gives nothing", () => {
  const d = P.documentTotal("Acme\nSubtotal 90.00\nTax 10.00\nTotal due $100.00\nAmount paid $100.00\nDate: Jan 5, 2026", "invoice");
  assert.equal(d.amount, 10000);
  assert.equal(d.date, "2026-01-05");
  assert.match(d.description, /^Invoice: Acme/);
  assert.equal(P.documentTotal("Nothing to see", "receipt"), null);
});

test("a CSV with one signed Amount column: negatives are paid out, others are deposits; bad rows are skipped", () => {
  const r = P.parseCsv("Posted Date,Payee,Amount\n2026-01-02,Landlord,-900.00\n2026-01-03,Paycheck,1500.00\nnot a date,Oops,5.00\n2026-01-04,Zero,0.00\n", "Exhibit 9");
  assert.deepEqual(r.lines.map(l => [l.description, l.amount, l.kind, l.row]), [["Landlord", 90000, "payment", 2], ["Paycheck", 150000, "deposit", 3]]);
  assert.match(P.parseCsv("Date,Amount", "x").error, /no rows/);
});

test("flags: a receipt with no payment, and a month with no statement activity", () => {
  const c = { payments: "broken" };
  P.add(c, [
    { date: "2026-01-10", description: "Rent", amount: 90000, kind: "payment", cite: "Exhibit 1, Pg 1", source: "statement" },
    { date: "2026-03-10", description: "Rent", amount: 90000, kind: "payment", cite: "Exhibit 1, Pg 3", source: "statement" },
    { date: "2026-02-01", description: "Receipt: Hardware", amount: 1234, kind: "receipt", cite: "Exhibit 2, Pg 1", source: "receipt" },
    { date: "2026-02-01", description: "nothing", amount: 0, kind: "payment", cite: "Exhibit 2, Pg 2" }
  ]);
  assert.equal(c.payments.lines.length, 3, "a zero amount isn't added, and a broken payments value is repaired");
  const f = P.flags(c).map(x => x.text).join("\n");
  assert.match(f, /Receipt for \$12\.34 \(Exhibit 2, Pg 1\) doesn't match a payment/);
  assert.match(f, /No statement transactions for 2026-02\./);
  assert.doesNotMatch(f, /double payment/, "the same rent two months apart isn't a double payment");
});

test("review: lines already in the trail, possible duplicates from elsewhere, and new ones", () => {
  const c = {};
  P.add(c, [{ date: "2026-01-10", description: "Rent", amount: 90000, kind: "payment", cite: "Exhibit 1, Pg 1", source: "statement" }]);
  const r = P.review(c, [
    { date: "2026-01-10", description: "Rent", amount: 90000, kind: "payment", cite: "Exhibit 1, Pg 1" },
    { date: "2026-01-10", description: "RENT ONLINE", amount: 90000, kind: "payment", cite: "Exhibit 4, Pg 2" },
    { date: "2026-01-11", description: "Water", amount: 8215, kind: "payment", cite: "Exhibit 4, Pg 2" }
  ]);
  assert.deepEqual(r.map(l => l.status), ["have", "maybe", "new"]);
});

test("filter: words, dates and direction", () => {
  const lines = [
    { date: "2026-01-02", description: "Landlord rent", amount: 90000, kind: "payment" },
    { date: "2026-02-03", description: "Paycheck", amount: 150000, kind: "deposit" },
    { date: "2026-03-04", description: "Rent late fee", amount: 5000, kind: "payment" }
  ];
  assert.deepEqual(P.filter(lines, { q: "rent" }).map(l => l.date), ["2026-01-02", "2026-03-04"]);
  assert.deepEqual(P.filter(lines, { from: "2026-02-01", to: "2026-02-28" }).map(l => l.description), ["Paycheck"]);
  assert.deepEqual(P.filter(lines, { dir: "in" }).map(l => l.description), ["Paycheck"]);
  assert.equal(P.filter(lines, { dir: "out", q: "LATE" }).length, 1);
});

test("fromModel: dates without a year take the statement's, balances and bad rows are left out", () => {
  const r = P.fromModel({ transactions: [
    { date: "03/04", description: "ACME HARDWARE", amount: 45.1, direction: "out" },
    { date: "03/05/2026", description: "Deposit  payroll", amount: "1,200.00", direction: "in" },
    { date: "03/31", description: "Ending balance", amount: 999, direction: "in" },
    { date: "", description: "no date", amount: 1, direction: "out" },
    null
  ] }, { cite: "Exhibit 7, Pg 1", year: "2026" });
  assert.deepEqual(r.map(l => [l.date, l.description, l.amount, l.kind, l.cite]), [
    ["2026-03-04", "ACME HARDWARE", 4510, "payment", "Exhibit 7, Pg 1"],
    ["2026-03-05", "Deposit payroll", 120000, "deposit", "Exhibit 7, Pg 1"]
  ]);
  assert.deepEqual(P.fromModel("nonsense"), []);
  assert.ok(P.STATEMENT_SCHEMA.json_schema && P.statementMessages("x")[1].content.includes("x"));
});

test("balance check: a statement whose rows add up to its closing balance, and one that doesn't (#1226)", () => {
  const ex = { id: "Exhibit 1", pages: [{ rawText: STATEMENT }] };
  const lines = P.scanExhibits([ex]);
  const ok = P.balanceCheck(ex, lines);
  assert.deepStrictEqual([ok.opening, ok.closing, ok.moneyIn, ok.moneyOut, ok.rows, ok.ok, ok.way], [200000, 121785, 180000, 258215, 4, true, "bank"]);
  assert.match(P.balanceText(ok), /^Exhibit 1 adds up/);
  // A row the reader missed
  const missed = P.balanceCheck(ex, lines.filter(l => l.amount !== 8215));
  assert.strictEqual(missed.ok, false);
  assert.strictEqual(Math.abs(missed.diff), 8215);
  assert.match(P.balanceText(missed), /off by \$82\.15\)\. A row may be missing/);
  // A row read the wrong way round
  const flipped = P.balanceCheck(ex, lines.map(l => (l.amount === 180000 ? { ...l, kind: "payment" } : l)));
  assert.deepStrictEqual(flipped.flip.map(l => l.amount), [180000]);
  assert.match(P.balanceText(flipped), /"PAYROLL DEPOSIT" \(\$1,800\.00\) was probably read the wrong way round/);
  // Rows from another exhibit don't count, and a page without balances isn't checked
  assert.strictEqual(P.balanceCheck(ex, lines.map(l => ({ ...l, cite: "Exhibit 9, Pg 1" }))).rows, 0);
  assert.strictEqual(P.balanceCheck({ id: "Exhibit 2", pages: [{ rawText: INVOICE }] }, lines), null);
  assert.deepStrictEqual(P.balanceChecks([ex, { id: "Exhibit 2", pages: [{ rawText: INVOICE }] }], lines).map(c => c.exhibit), ["Exhibit 1"]);
});

test("balance check: a card statement, where charges add to what's owed and a payment takes it down", () => {
  const card = { id: "Exhibit 4", pages: [{ rawText: "Card statement 2026\nPrevious balance $300.00\n03/03 Grocery Mart 45.20\n03/10 Payment thank you (300.00)\nNew balance $45.20\nMinimum payment due $25.00" }] };
  const lines = P.scanExhibits([card]);
  const c = P.balanceCheck(card, lines);
  assert.deepStrictEqual([c.way, c.ok, c.moneyOut, c.moneyIn], ["card", true, 4520, 30000]);
  assert.match(P.balanceText(c), /\$300\.00 owed, plus \$45\.20 charged, less \$300\.00 paid/);
  // Kept lines keep the sign, so the check still works on the trail
  const data = {};
  P.add(data, lines);
  assert.strictEqual(P.balanceCheck(card, data.payments.lines).ok, true);
});
