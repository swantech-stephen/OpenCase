const test = require("node:test");
const assert = require("node:assert");
const CR = require("../modules/credit-report");
const CD = require("../modules/credit-dispute");

// Two made-up reports in different layouts
const EXPERIAN = [
  { cite: "EX-1, Pg 1", text: `Experian Personal Credit Report
Report date: 11/02/2026
Prepared for: PAT SAMPLE  SSN 123-45-6789
Accounts
CAPITAL ONE BANK USA NA
Account Number: 517805XXXXXX4321
Account Type: Credit card  Date Opened: 03/2018
Balance: $1,250  Status: Open. Never late.
Payment history: OK OK OK OK OK OK
MIDLAND CREDIT MGMT
Account Number: 8841XXXX7788
Account Type: Collection  Date Opened: 06/2022
Balance: $640  Status: Collection account
` },
  { cite: "EX-1, Pg 2", text: `SUNRISE AUTO FINANCE
Account Number: 99001122334455
Account Type: Auto loan  Date Opened: 01/2021
Balance: $8,400  Status: Open
Payment history: OK OK 30 OK OK OK
Inquiries
ACME MOTORS  08/14/2026
` }
];
const TRANSUNION = [
  { cite: "EX-2, Pg 1", text: `TransUnion Credit Report
Date of report: 2026-11-05
Adverse Accounts
CAPITAL ONE #517805******4321
Date Opened: 03/15/2018  Balance: $3,980  Pay Status: >30 days late<
Payment History: OK OK 30 60 OK OK
SUNRISE AUTO FIN #9900****4455
Date Opened: 01/10/2021  Balance: $8,400  Pay Status: Current; Paid or paying as agreed
Payment History: OK OK OK OK OK OK
Regarding Inquiries
ACME MOTORS 08/14/2026
BIG BOX CARD SERVICES 09/01/2026
` }
];

test("reads accounts, collections and inquiries from two layouts, with quotes and pages, no full numbers", () => {
  const ex = CR.readText(EXPERIAN);
  assert.strictEqual(ex.bureau, "experian");
  assert.strictEqual(ex.reportDate, "2026-11-02");
  assert.deepStrictEqual(ex.accounts.map(a => [a.creditor, a.last4, a.balance, a.opened]), [
    ["CAPITAL ONE BANK USA NA", "4321", 125000, "2018-03"], ["MIDLAND CREDIT MGMT", "7788", 64000, "2022-06"], ["SUNRISE AUTO FINANCE", "4455", 840000, "2021-01"]]);
  assert.strictEqual(ex.accounts[1].collection, true);
  assert.strictEqual(ex.accounts[2].lates, 1);
  assert.strictEqual(ex.accounts[2].cite, "EX-1, Pg 2");
  assert.match(ex.accounts[0].quotes.balance, /Balance: \$1,250/);
  assert.deepStrictEqual(ex.inquiries.map(i => [i.name, i.date]), [["ACME MOTORS", "2026-08-14"]]);
  const all = JSON.stringify(ex);
  assert.ok(!/517805|123-45|99001122334455/.test(all), "no full account or Social Security numbers kept");

  const tu = CR.readText(TRANSUNION);
  assert.strictEqual(tu.bureau, "transunion");
  assert.strictEqual(tu.reportDate, "2026-11-05");
  assert.deepStrictEqual(tu.accounts.map(a => [a.creditor, a.last4, a.balance, a.lates]), [["CAPITAL ONE", "4321", 398000, 2], ["SUNRISE AUTO FIN", "4455", 840000, 0]]);
  assert.strictEqual(tu.inquiries.length, 2);
});

test("compares the same account across bureaus and finds where they disagree", () => {
  const c = {};
  CR.add(c, CR.readText(EXPERIAN), { exhibitUid: "u1", cite: "EX-1" });
  CR.add(c, CR.readText(TRANSUNION), { exhibitUid: "u2", cite: "EX-2" });
  const groups = CR.compare(c);
  const cap = groups.find(g => /CAPITAL/.test(g.creditor));
  assert.strictEqual(cap.rows.length, 2);
  assert.deepStrictEqual(cap.diffs.map(d => d.field).sort(), ["balance", "history", "status"]);
  assert.match(cap.diffs.find(d => d.field === "balance").text, /Experian: \$1,250; TransUnion: \$3,980/);
  const auto = groups.find(g => /SUNRISE/.test(g.creditor));
  assert.strictEqual(auto.rows.length, 2, "SUNRISE AUTO FINANCE and SUNRISE AUTO FIN are the same account");
  assert.deepStrictEqual(auto.diffs.map(d => d.field), ["history"]);
  const mid = groups.find(g => /MIDLAND/.test(g.creditor));
  assert.deepStrictEqual(mid.missing, ["TransUnion"]);
  assert.match(CR.summaryLine(c), /2 reports read, 5 accounts, 2 where bureaus disagree/);
  // Reading the same exhibit again replaces it
  CR.add(c, CR.readText(TRANSUNION), { exhibitUid: "u2", cite: "EX-2" });
  assert.strictEqual(CR.list(c).length, 2);
});

test("an account becomes an item to dispute with its quote, page and the disagreement", () => {
  const c = {};
  CR.add(c, CR.readText(EXPERIAN), { exhibitUid: "u1", cite: "EX-1" });
  const { report } = CR.add(c, CR.readText(TRANSUNION), { exhibitUid: "u2", cite: "EX-2" });
  const cap = report.accounts.find(a => /CAPITAL/.test(a.creditor));
  const item = CR.disputeItem(c, report.id, cap.id);
  assert.strictEqual(item.problem, "wrongLate");
  assert.deepStrictEqual(item.bureaus, ["transunion"]);
  assert.strictEqual(item.account, "ending 4321");
  assert.match(item.proof, /TransUnion report dated 2026-11-05, EX-2, Pg 1: "Date Opened.*Balance: \$3,980/);
  assert.match(item.proof, /Balance differs/);
  const r = CD.addItem(c, item);
  assert.ok(r.item && !r.error);
  assert.match(CD.letterHtml(c, { to: "transunion" }), /CAPITAL ONE.*ending 4321.*Balance differs/);
  assert.ok(CR.disputeItem(c, report.id, "A99").error);
});

test("the model's reading keeps only accounts whose words are on the page, and masks numbers", () => {
  const parsed = { bureau: "experian", report_date: "Nov 2026", inquiries: [{ name: "ACME MOTORS", date: "08/14/2026", quote: "ACME MOTORS  08/14/2026", page: 2 }], accounts: [
    { creditor: "CAPITAL ONE BANK USA NA", last4: "517805XXXXXX4321", type: "Credit card", opened: "03/2018", balance: "$1,250", status: "Open. Never late.", payment_history: "OK OK", late_marks: 0, collection: false, quote: "Account Number: 517805XXXXXX4321", page: 1 },
    { creditor: "MADE UP LENDER", last4: "0000", type: "", opened: "", balance: "1", status: "", payment_history: "", late_marks: 0, collection: false, quote: "MADE UP LENDER acct 0000", page: 1 }] };
  const m = CR.fromModel(parsed, EXPERIAN);
  assert.deepStrictEqual(m.accounts.map(a => a.creditor), ["CAPITAL ONE BANK USA NA"]);
  assert.strictEqual(m.accounts[0].last4, "4321");
  assert.strictEqual(m.accounts[0].balance, 125000);
  assert.ok(!/517805/.test(m.accounts[0].quote));
  assert.strictEqual(m.reportDate, "2026-11");
  assert.strictEqual(m.inquiries.length, 1);
  assert.strictEqual(CR.add({}, { accounts: [], inquiries: [] }).error.length > 0, true);
  assert.ok(CR.looksLike(EXPERIAN[0].text));
  assert.ok(!CR.looksLike("COMPLAINT FOR DAMAGES. Plaintiff Experian ..."));
});
