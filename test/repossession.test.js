const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/repossession");
const DeadlineRules = require("../modules/deadline-rules");

const repo = () => {
  const c = {};
  R.set(c, { lender: "Fast Auto <Credit>", account: "L-77", vehicle: "2019 Honda Civic", vin: "1hgcv-1f3x", amountFinanced: "18,000", financeCharge: "4,200", repoOn: "2026-02-01", balanceAtRepo: "12,000", repoExpenses: "800", saleOn: "2026-02-20", salePrice: "5,000", valuation: "11,000", deficiencyClaimed: "9,100" });
  return c;
};

test("validation and figures", () => {
  const c = {};
  assert.match(R.set(c, { saleOn: "Feb 20" }).error, /YYYY-MM-DD/);
  assert.match(R.set(c, { saleKind: "garage" }).error, /private/);
  const r = repo();
  assert.equal(R.read(r).vin, "1HGCV1F3X");
  const f = R.figures(r);
  assert.equal(f.computed, 780000);
  assert.equal(f.gap, 130000);
  assert.equal(Math.round(f.priceShare * 100), 45);
  assert.equal(f.minimumRemedy, 420000 + 180000);
});

test("warnings", () => {
  const c = repo();
  let w = R.warnings(c, { today: "2026-03-01" }).join(" | ");
  assert.match(w, /No notice of the sale/);
  assert.match(w, /45% of the value/);
  assert.match(w, /\$1,300\.00 more/);
  assert.match(w, /explanation of how the deficiency/);
  assert.match(w, /\$6,000\.00 by these numbers/);
  R.set(c, { noticeOn: "2026-02-15", explanationRequestedOn: "2026-03-01", propertyLeft: "Tools and a car seat", breachOfPeace: true });
  w = R.warnings(c, { today: "2026-03-20" }).join(" | ");
  assert.match(w, /5 days before the sale/);
  assert.match(w, /due 2026-03-15/);
  assert.match(w, /personal property/);
  assert.match(w, /breach of the peace/);
  assert.doesNotMatch(w, /No notice of the sale/);
  const before = {};
  R.set(before, { repoOn: "2026-02-01" });
  assert.match(R.warnings(before).join(" "), /redeem/);
});

test("letters", () => {
  const c = repo();
  R.set(c, { propertyLeft: "Tools", breachOfPeace: true, breachNote: "taken from my locked garage" });
  const a = R.accountingHtml(c, { me: "Jane Roe", today: "2026-03-01" });
  assert.match(a, /Fast Auto &lt;Credit&gt;/);
  assert.match(a, /§ 9-616/);
  assert.match(a, /pick it up/);
  const d = R.disputeHtml(c, { today: "2026-03-01" });
  assert.match(d, /did not receive a notice/);
  assert.match(d, /far below its value of about \$11,000\.00/);
  assert.match(d, /locked garage/);
  assert.match(d, /\$9,100\.00/);
});

test("deadlines", () => {
  const c = {};
  R.set(c, { lender: "Fast Auto", saleOn: "2099-02-20", explanationRequestedOn: "2099-03-01" });
  const e = DeadlineRules.list(c, { now: new Date("2099-02-10T12:00:00Z") }).filter(x => /^repo-/.test(x.kind)).map(x => [x.kind, x.due]).sort();
  assert.deepEqual(e, [["repo-explanation", "2099-03-15"], ["repo-sale", "2099-02-20"]]);
});

test("case kind: repossession", () => {
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "My car was repossessed and now they say I owe a deficiency" } }).id, "repossession");
});
