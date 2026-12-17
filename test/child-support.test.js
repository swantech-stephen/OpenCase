const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/child-support");
const DeadlineRules = require("../modules/deadline-rules");

test("validation", () => {
  const c = {};
  assert.match(C.set(c, { state: "ZZ" }).error, /State/);
  assert.match(C.set(c, { role: "kid" }).error, /payer or receiver/);
  assert.match(C.set(c, { orderOn: "last year" }).error, /orderOn/);
  assert.match(C.set(c, { orderAmount: "lots" }).error, /orderAmount/);
  assert.match(C.set(c, { now: { days: 400 } }).error, /days a year/);
  assert.match(C.set(c, { children: 1.5 }).error, /whole number/);
  C.set(c, { state: "FL", orderAmount: "800", then: { me: "4,000" }, now: { me: "3,000" } });
  const t = C.read(c);
  assert.equal(t.orderAmount, 80000);
  assert.equal(t.then.me, 400000);
  assert.equal(t.proof.length, C.PROOF.length);
});

test("changes against the state's test", () => {
  const c = {};
  C.set(c, { state: "TX", orderOn: "2024-06-01", orderAmount: "1000", worksheetAmount: "850", then: { me: 500000, other: 300000, days: 100 }, now: { me: 400000, other: 300000, days: 140 } });
  let x = C.changes(c, { today: "2026-06-01" });
  assert.equal(x.me, -20);
  assert.equal(x.combined, -12.5);
  assert.equal(x.days, 40);
  assert.equal(x.guidelinePct, -15);
  assert.equal(x.meetsPct, true, "$150 is over $100 in Texas");
  assert.equal(x.eligibleOn, "2027-06-01");
  assert.equal(x.yearsOk, false);
  C.set(c, { state: "FL", worksheetAmount: "940" });
  x = C.changes(c);
  assert.equal(x.meetsPct, false, "6% and $60: Florida needs 15% too");
  C.set(c, { worksheetAmount: "1200" });
  assert.equal(C.changes(c).meetsPct, true);
});

test("warnings", () => {
  const c = {};
  assert.match(C.warnings(c).join(" | "), /Pick the state[\s\S]*date and monthly amount[\s\S]*calculator/);
  C.set(c, { state: "NC", role: "payer", orderOn: "2025-01-01", orderAmount: "500", worksheetAmount: "450", then: { me: 300000 }, now: { me: 200000 } });
  const w = C.warnings(c, { today: "2026-01-01" }).join(" | ");
  assert.match(w, /only 10% different; N\.C\. Gen\. Stat\. § 50-13\.7.*looks for 15%/);
  assert.match(w, /looks at 3 years/);
  assert.match(w, /Keep paying the current amount/);
  assert.match(w, /Proof still to gather: Last 3 pay stubs/);
  C.read(c).proof.forEach(p => C.toggleProof(c, p.id, true));
  assert.doesNotMatch(C.warnings(c).join(), /Proof still/);
  assert.match(C.addProof(c, "").error, /document/);
  assert.equal(C.addProof(c, "Letter from employer").proof.id, `P${C.PROOF.length + 1}`);
});

test("drafts and deadlines", () => {
  const c = {};
  C.set(c, { state: "GA", county: "Cobb", children: 2, orderOn: "2023-03-01", orderAmount: "900", worksheetAmount: "700", reason: "I was laid off <in May>", then: { me: 500000, days: 80 }, now: { me: 300000, days: 120 }, hearingOn: "2099-02-01", reviewOn: "2099-01-15" });
  const p = C.petitionOutlineHtml(c);
  assert.match(p, /March 1, 2023 in Cobb County, \$900\.00 a month for 2 children/);
  assert.match(p, /\$5,000\.00 → \$3,000\.00 a month/);
  assert.match(p, /80 → 120 days a year/);
  assert.match(p, /\$700\.00 a month, 22\.2% less/);
  assert.match(p, /laid off &lt;in May&gt;/);
  assert.match(C.reviewRequestHtml(c, { name: "Pat" }), /currently \$900\.00 a month/);
  const e = DeadlineRules.list(c, { now: new Date("2099-01-05T12:00:00Z") }).filter(x => x.kind === "child-support");
  assert.deepEqual(e.map(x => x.due).sort(), ["2099-01-15", "2099-02-01"]);
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "I lost my job and need to lower my child support" } }).id, "support");
});
