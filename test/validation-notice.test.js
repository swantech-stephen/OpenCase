const test = require("node:test");
const assert = require("node:assert");
const V = require("../modules/validation-notice");
const D = require("../modules/debt-collectors");

// A made-up notice in the model form's words
const NOTICE = [{ cite: "Exhibit 7, Pg 1", text: `Summit Recovery Associates LLC
PO Box 1000, Springfield
Date: January 15, 2027
Summit Recovery Associates LLC is a debt collector. We are trying to collect a debt that you owe to Northfield Bank. We will use any information you give us to help collect the debt.
Our information shows:
You had a Visa credit card from Northfield Bank with account number ****4821.
As of October 1, 2026, you owed: $2,310.45
Between October 1, 2026 and today:
You were charged this amount in interest: + $112.30
You were charged this amount in fees: + $35.00
You paid or were credited this amount toward the debt: – $200.00
Total amount of the debt now: $2,257.75
How can you dispute the debt?
Call or write to us by February 24, 2027, to dispute all or part of the debt.` }];

test("reads a model-form validation notice; it adds up; fills Debt collectors with the printed date", () => {
  const r = V.readText(NOTICE);
  assert.deepStrictEqual(r.fields, { collector: "Summit Recovery Associates LLC", creditor: "Northfield Bank", account: "4821", noticeDate: "2027-01-15", itemDate: "2026-10-01",
    owedThen: 231045, interest: 11230, fees: 3500, paid: 20000, total: 225775, disputeBy: "2027-02-24" });
  assert.match(r.quotes.total.quote, /Total amount of the debt now: \$2,257\.75/);
  assert.strictEqual(r.quotes.disputeBy.cite, "Exhibit 7, Pg 1");
  assert.deepStrictEqual(V.check(r), { expected: 225775, ok: true, problems: [], missing: [] });

  const c = {};
  const a = V.apply(c, r, D, { exhibitUid: "u7", cite: "Exhibit 7", receivedOn: "2027-01-20", today: "2027-01-21" });
  assert.ok(a.added);
  assert.deepStrictEqual([a.collector.name, a.collector.account, a.collector.amount, a.collector.creditor, a.collector.noticeReceivedOn, a.collector.disputeByPrinted], ["Summit Recovery Associates LLC", "4821", 225775, "Northfield Bank", "2027-01-20", "2027-02-24"]);
  const dl = D.deadlineEntries(c, { today: "2027-01-21" });
  assert.strictEqual(dl[0].due, "2027-02-24");
  assert.match(dl[0].rule, /printed on Summit Recovery Associates LLC's validation notice/);
  // The same collector again updates it rather than adding another
  assert.strictEqual(V.apply(c, r, D, {}).added, false);
  assert.strictEqual(D.read(c).collectors.length, 1);
});

test("says where the itemization doesn't add up and what's missing; the model's fields must be on the page", () => {
  const bad = [{ cite: "Pg 1", text: NOTICE[0].text.replace("$2,257.75", "$2,457.75").replace(/Call or write.*$/m, "") }];
  const k = V.check(V.readText(bad));
  assert.deepStrictEqual(k.problems, ["The itemization comes to $2,257.75 ($2,310.45 owed + $112.30 interest + $35.00 fees − $200.00 paid), but the total printed is $2,457.75, a difference of $200.00."]);
  assert.deepStrictEqual(k.missing, ["a date to dispute by"]);
  const short = V.check({ fields: { collector: "X", creditor: "Y", itemDate: "2026-10-01", owedThen: 1000, total: 1000, noticeDate: "2027-01-15", disputeBy: "2027-01-30" } });
  assert.match(short.missing[0], /interest, fees and payments/);
  assert.match(short.problems[0], /15 days after the letter's date/);

  const m = V.fromModel({ collector: "Summit Recovery Associates LLC", creditor: "Northfield Bank", original_creditor: "", account_last4: "4821", notice_date: "2027-01-15", itemization_date: "2026-10-01",
    owed_then: "2310.45", interest: "112.30", fees: "35", paid: "200", total: "9999.00", dispute_by: "2027-02-24",
    quotes: [{ field: "total", quote: "Total amount of the debt now: $2,257.75", page: 1 }, { field: "owed_then", quote: "As of October 1, 2026, you owed: $2,310.45", page: 1 }, { field: "fees", quote: "fees of $35 made up", page: 1 }] }, NOTICE);
  assert.deepStrictEqual(m.fields, { owedThen: 231045 });
  assert.ok(V.looksLike(NOTICE[0].text));
});
