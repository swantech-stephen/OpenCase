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
