const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/loan-statements");
const M = require("../modules/mortgage-servicer");

// Three made-up statements in a row; the March payment is only partly applied
const st = (date, due, recv, paid, p, i, e, principal, extra = "") => [{ cite: `Statement ${date}, Pg 1`, text: `Lakeside Home Loans\nMortgage Statement\nStatement Date: ${date}\nLoan Number: ****7731\nPayment Due Date: ${due}\nAmount Due: $1,450.00\nPast Payments Breakdown\nPayment Received On: ${recv}\nPayment Received: $${paid}\nApplied to Principal: $${p}\nApplied to Interest: $${i}\nApplied to Escrow: $${e}\nPrincipal Balance: $${principal}\nEscrow Balance: $2,100.00\nMonthly Escrow Payment: $400.00\n${extra}` }];
const JAN = st("01/05/2027", "02/01/2027", "01/02/2027", "1,450.00", "300.00", "750.00", "400.00", "180,000.00");
const FEB = st("02/05/2027", "03/01/2027", "02/01/2027", "1,450.00", "301.50", "748.50", "400.00", "179,698.50");
const MAR = st("03/05/2027", "04/01/2027", "02/28/2027", "1,450.00", "0.00", "747.00", "400.00", "179,698.50", "Unapplied Funds: $303.00\nLate Fee: $58.00");

test("reads a statement with each number's words", () => {
  const r = S.readText(FEB);
  assert.deepStrictEqual(r.fields, { statementDate: "2027-02-05", dueDate: "2027-03-01", receivedOn: "2027-02-01", amountDue: 145000, paymentReceived: 145000, toPrincipal: 30150, toInterest: 74850, toEscrow: 40000,
    principal: 17969850, escrowBalance: 210000, escrowPayment: 40000, loanNumber: "7731" });
  assert.strictEqual(r.quotes.principal.quote, "Principal Balance: $179,698.50");
  assert.strictEqual(r.quotes.principal.cite, "Statement 02/05/2027, Pg 1");
});

test("three months in a row: the misapplied payment and the late fee after an on-time payment", () => {
  const c = {};
  [MAR, JAN, FEB].forEach((p, i) => S.add(c, S.readText(p), { loanId: "LN1", exhibitUid: `u${i}`, cite: p[0].cite.replace(", Pg 1", "") }));
  const { rows, points } = S.lineUp(S.list(c, "LN1"));
  assert.deepStrictEqual(rows.map(s => s.fields.statementDate), ["2027-01-05", "2027-02-05", "2027-03-05"]);
  assert.strictEqual(points.length, 2);
  assert.match(points[0].what, /payment of \$1,450\.00 was received but only \$1,147\.00 was applied.*\$303\.00 is shown as unapplied/);
  assert.deepStrictEqual([points[0].kind, points[0].amount], ["applied", 30300]);
  assert.match(points[1].what, /late fee of \$58\.00 .* received on 2027-02-28, by the 2027-03-01 due date/);
  assert.strictEqual(points[1].kind, "fees");
  assert.deepStrictEqual(S.payments(rows).map(p => [p.on, p.amount, p.balance]), [["2027-01-02", 145000, 18000000], ["2027-02-01", 145000, 17969850], ["2027-02-28", 145000, 17969850]]);
  // The points become errors for a notice of error
  const m = {};
  points.forEach(p => M.addError(m, { kind: p.kind, on: p.on, what: p.what, amount: p.amount / 100 }));
  const l = M.addLetter(m, { type: "noe" });
  assert.ok(M.noticeHtml(m, l.letter.id).includes("late fee of $58.00"));
});

test("the model's numbers are kept only with their words on the page", () => {
  const r = S.fromModel({ principal: "$179,698.50", lateFee: "$99.00", quotes: [{ field: "principal", quote: "Principal Balance: $179,698.50", page: 1 }, { field: "lateFee", quote: "Late Fee: $99.00" }] }, FEB);
  assert.deepStrictEqual(Object.keys(r.fields), ["principal"]);
});

test("a principal balance that goes up, and an escrow payment that changes", () => {
  const up = st("04/05/2027", "05/01/2027", "04/01/2027", "1,450.00", "302.00", "746.00", "402.00", "179,900.00").map(p => ({ ...p, text: p.text.replace("Monthly Escrow Payment: $400.00", "Monthly Escrow Payment: $460.00") }));
  const rows = [S.readText(FEB), S.readText(up)].map((r, i) => ({ id: `ST${i + 1}`, cite: `S${i + 1}`, fields: r.fields }));
  const { points } = S.lineUp(rows);
  assert.deepStrictEqual(points.map(p => p.kind), ["applied", "escrow"]);
  assert.match(points[0].what, /principal balance went up from \$179,698\.50 to \$179,900\.00/);
  assert.match(points[1].what, /escrow payment changed from \$400\.00 to \$460\.00/);
});
