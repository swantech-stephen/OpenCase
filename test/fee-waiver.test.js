const test = require("node:test");
const assert = require("node:assert");
const F = require("../modules/fee-waiver");

test("poverty guideline by household and region", () => {
  assert.strictEqual(F.povertyLine(1), 15650);
  assert.strictEqual(F.povertyLine(4), 15650 + 3 * 5500);
  assert.strictEqual(F.povertyLine(2, "AK"), 19550 + 6880);
  assert.strictEqual(F.povertyLine(0), 15650);
});

test("numbers and summary from the form, without predicting the result", () => {
  const f = { household: 3, income: { wages: "1,800", benefits: "$200" }, expenses: { housing: 1100, food: 500, utilities: 250 }, assets: { cash: 120, vehicle: 2000 }, benefits: ["snap", "bogus"] };
  const n = F.numbers(f);
  assert.strictEqual(n.monthlyIncome, 2000);
  assert.strictEqual(n.yearlyIncome, 24000);
  assert.strictEqual(n.guideline, 26650);
  assert.strictEqual(n.percentOfGuideline, 90);
  assert.strictEqual(n.leftOver, 150);
  assert.strictEqual(n.assets, 2120);
  assert.deepStrictEqual(n.benefits, ["SNAP (food stamps)"]);
  const s = F.summary(f).join(" ");
  assert.match(s, /90% of it/);
  assert.doesNotMatch(s, /will be granted|likely to be granted|you are eligible/i);
  assert.match(s, /Each court decides/);
});

test("the draft: federal declaration vs. Georgia affidavit with a notary block", () => {
  const f = { household: 1, income: { wages: 900 }, expenses: { housing: 700 }, debts: "Medical bills <$4,000>", employer: "Acme" };
  const us = F.bodyHtml(f, { name: "Jane Doe", lawId: "US" });
  assert.match(us, /28 U\.S\.C\. § 1915/);
  assert.match(us, /penalty of perjury/);
  assert.match(us, /\$900/);
  assert.match(us, /&lt;\$4,000&gt;/);
  assert.strictEqual(F.notaryHtml("US"), "");
  const ga = F.bodyHtml(f, { name: "Jane Doe", lawId: "GA" });
  assert.match(ga, /9-15-2/);
  assert.match(ga, /swear or affirm/);
  assert.match(F.notaryHtml("GA"), /Notary/);
});

test("a denial with a pay-by date goes on the calendar once, and comes off when granted", () => {
  const cd = { clerkCalendarEvents: [{ type: "Hearing", date: "2026-01-02", title: "x" }] };
  F.syncCalendar(cd, { outcome: "denied", payBy: "2026-02-01" });
  F.syncCalendar(cd, { outcome: "denied", payBy: "2026-02-03" });
  const pay = cd.clerkCalendarEvents.filter(e => e.feeWaiver);
  assert.strictEqual(pay.length, 1);
  assert.strictEqual(pay[0].date, "2026-02-03");
  F.syncCalendar(cd, { outcome: "granted" });
  assert.strictEqual(cd.clerkCalendarEvents.length, 1);
  assert.strictEqual(F.courtForm([{ title: "Summons" }, { title: "Affidavit of Indigence" }]).title, "Affidavit of Indigence");
});

test("fromPayments: three full months of household spending averaged by kind, business costs left out (#1163)", () => {
  const FW = require("../modules/fee-waiver");
  const line = (date, description, dollars, extra = {}) => ({ id: date + description, date, description, amount: dollars * 100, kind: "payment", ...extra });
  const c = { payments: { lines: [
    line("2026-09-01", "Rent to landlord", 900), line("2026-10-01", "Rent to landlord", 900), line("2026-11-01", "Rent to landlord", 900),
    line("2026-10-12", "Kroger groceries", 300), line("2026-11-12", "Kroger", 150, { kind: "receipt" }),
    line("2026-11-20", "Doctor visit", 90, { category: "Medical" }),
    line("2026-11-21", "Fence posts", 400, { category: "Supplies" }),          // a farm cost
    line("2026-12-02", "Rent to landlord", 900),                                 // this month: not a full month yet
    line("2026-08-01", "Rent to landlord", 900),                                 // before the window
    line("2026-10-05", "Paycheck", 2000, { kind: "deposit" }),
  ] } };
  const out = FW.fromPayments(c, { today: "2026-12-20" });
  assert.deepEqual([out.from, out.to, out.months], ["2026-09", "2026-11", 3]);
  assert.deepEqual(out.expenses, { housing: 900, food: 150, medical: 30 });
  assert.deepEqual(out.counts, { housing: 3, food: 2, medical: 1 });
  assert.equal(out.skipped, 1);
  assert.equal(FW.fromPayments({}, { today: "2026-12-20" }).used, 0);
});
