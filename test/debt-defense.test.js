// Sued over a debt (#775): facts, standing, time limit, amount, defenses, letters and deadlines
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../modules/debt-defense");

const debt = () => {
  const c = {};
  D.set(c, { plaintiff: "Acme Debt Buyers LLC", originalCreditor: "Big Bank", buyer: true, account: "4111 1111 1111 1234", kind: "card",
    claimed: "2,500.00", principal: "2000", interest: "400", fees: "50", lastPaymentOn: "2019-03-15", suedOn: "2024-06-01" });
  return c;
};

test("set keeps the last 4, cents and dates, and rejects bad values", () => {
  const c = debt();
  assert.equal(c.debtCase.account, "1234");
  assert.equal(c.debtCase.claimed, 250000);
  assert.match(D.set(c, { kind: "lease" }).error, /Kind/);
  assert.match(D.set(c, { claimed: "lots" }).error, /amount/);
  assert.match(D.set(c, { suedOn: "June 1" }).error, /date/);
  assert.match(D.set(c, { papers: { receipt: true } }).error, /Unknown/);
});

test("time limit: a credit card in Georgia is 4 to 6 years, so a suit at 5 years is 'maybe'", () => {
  const c = debt();
  const t = D.timeLimit(c, { law: "GA" });
  assert.deepEqual(t.years, [4, 6]);
  assert.equal(t.earliest, "2023-03-15");
  assert.equal(t.latest, "2025-03-15");
  assert.equal(t.verdict, "maybe");
  assert.equal(D.timeLimit(c, { law: "TX" }).verdict, "late");
  D.set(c, { kind: "written" });
  assert.equal(D.timeLimit(c, { law: "GA" }).verdict, "in-time");
  assert.equal(D.timeLimit(c, { law: "US" }).known, false);
  assert.ok(D.warnings(c, { law: "US" }).some(w => /doesn't have this court's time limits/.test(w)));
  assert.ok(D.warnings(debt(), { law: "TX" }).some(w => /392\.307/.test(w)));
});

test("standing lists the missing papers; the original creditor needn't show a sale", () => {
  const c = debt();
  D.set(c, { papers: { billOfSale: true, statements: true } });
  const s = D.standing(c);
  assert.ok(s.have.includes(D.PAPERS.billOfSale));
  assert.ok(s.missing.includes(D.PAPERS.assignmentListsAccount));
  D.set(c, { buyer: false });
  assert.ok(!D.standing(c).missing.includes(D.PAPERS.billOfSale));
});

test("amount: parts that don't add up, and defenses to consider", () => {
  const c = debt();
  const a = D.amount(c);
  assert.equal(a.parts, 245000);
  assert.equal(a.matches, false);
  const names = D.defenses(c, { law: "GA" }).map(x => x.name);
  assert.ok(names.includes("Statute of limitations"));
  assert.ok(names.some(n => /standing/.test(n)));
  assert.ok(names.some(n => /doesn't add up/.test(n)));
  assert.ok(names.some(n => /Interest and fees/.test(n)));
});

test("dispute window, letter and requests", () => {
  const c = debt();
  D.set(c, { firstNoticeOn: "2024-06-10" });
  assert.deepEqual(D.deadlineEntries(c, { today: "2024-06-12" }).map(e => [e.id, e.due]), [["debt-dispute", "2024-07-10"]]);
  assert.ok(D.warnings(c, { law: "GA", today: "2024-06-12" }).some(w => /by July 10, 2024/.test(w)));
  D.set(c, { disputeSentOn: "2024-06-20" });
  assert.equal(D.deadlineEntries(c, { today: "2024-06-12" }).length, 0);
  const letter = D.disputeHtml(c, { name: "Pat Doe", date: "2024-06-20" });
  assert.match(letter, /1692g\(b\)/);
  assert.match(letter, /ending in 1234/);
  assert.match(letter, /not an acknowledgment/);
  const rfp = D.requestsHtml(c);
  assert.match(rfp, /REQUEST NO\. 1:/);
  assert.match(rfp, /bill of sale/i);
  assert.match(rfp, /ending in 1234/);
});

test("the defenses section for the answer has the ones that fit", () => {
  const html = D.defensesHtml(debt(), { law: "GA" });
  assert.match(html, /AFFIRMATIVE DEFENSES/);
  assert.match(html, /FIRST DEFENSE/);
  assert.match(html, /statute of limitations, including O\.C\.G\.A/);
  assert.match(html, /lacks standing/);
  assert.match(D.defensesHtml({}, {}), /Fill in/);
});
