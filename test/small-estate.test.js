const test = require("node:test");
const assert = require("node:assert");
const E = require("../modules/small-estate");
const DeadlineRules = require("../modules/deadline-rules");

test("validation", () => {
  const c = {};
  assert.match(E.set(c, { state: "ZZ" }).error, /State/);
  assert.match(E.set(c, { diedOn: "June" }).error, /Date of death/);
  assert.match(E.set(c, { will: "maybe" }).error, /yes, no or unknown/);
  assert.match(E.addHeir(c, {}).error, /name/);
  assert.match(E.addAsset(c, {}).error, /Describe/);
  assert.match(E.addAsset(c, { kind: "gold", description: "x" }).error, /Kind/);
  assert.match(E.addAsset(c, { kind: "bank", value: "much" }).error, /Value/);
  assert.equal(E.addAsset(c, { kind: "insurance", value: "10000" }).asset.outside, true);
  assert.equal(E.addAsset(c, { kind: "bank", value: "1,500.25" }).asset.value, 150025);
});

test("review totals what counts", () => {
  const c = {};
  E.set(c, { state: "NC", diedOn: "2026-03-01" });
  E.addHeir(c, { name: "Lee", relation: "spouse" });
  E.addAsset(c, { kind: "bank", value: "18000", holder: "First Bank" });
  E.addAsset(c, { kind: "vehicle", value: "7000" });
  E.addAsset(c, { kind: "real", value: "150000" });
  E.addAsset(c, { kind: "insurance", value: "50000" });
  let r = E.review(c);
  assert.equal(r.total, 2500000);
  assert.equal(r.outside, 5000000);
  assert.equal(r.limit, 3000000, "spouse as sole heir");
  assert.equal(r.underLimit, true);
  assert.equal(r.earliest, "2026-03-31");
  assert.equal(r.real, true);
  E.addHeir(c, { name: "Kim", relation: "child" });
  r = E.review(c);
  assert.equal(r.limit, 2000000);
  assert.equal(r.underLimit, false);
  E.set(c, { state: "FL" });
  assert.equal(E.review(c).total, 17500000, "Florida counts real estate");
  E.set(c, { state: "GA" });
  assert.equal(E.review(c).underLimit, null);
});

test("warnings", () => {
  const c = {};
  assert.match(E.warnings(c).join(" | "), /Pick the state[\s\S]*date of death[\s\S]*heirs/);
  E.set(c, { state: "TX", diedOn: "2026-05-01", will: "yes" });
  E.addHeir(c, { name: "Ana", relation: "child" });
  E.addAsset(c, { kind: "bank", value: "80000" });
  E.addAsset(c, { kind: "retirement", value: "20000" });
  const w = E.warnings(c, { today: "2026-05-10" }).join(" | ");
  assert.match(w, /\$80,000\.00, over the \$75,000\.00 limit/);
  assert.match(w, /can't be used until May 31, 2026/);
  assert.match(w, /only for an estate without a will/);
  assert.match(w, /\$20,000\.00 passes outside probate/);
  assert.match(w, /Tex\. Est\. Code ch\. 205/);
});

test("drafts, deadlines and case kind", () => {
  const c = {};
  E.set(c, { state: "CA", name: "Jo <Doe>", diedOn: "2099-01-01", county: "Fresno", will: "no" });
  E.addHeir(c, { name: "Sam", relation: "child" });
  E.addAsset(c, { kind: "bank", value: "12000", holder: "Valley CU", description: "Checking" });
  E.addAsset(c, { kind: "insurance", value: "25000", holder: "Life Co" });
  const a = E.affidavitOutlineHtml(c);
  assert.match(a, /Jo &lt;Doe&gt;, died January 1, 2099, a resident of Fresno County/);
  assert.match(a, /on or after February 10, 2099/);
  assert.match(a, /Sam, child/);
  assert.match(a, /Checking, held by Valley CU: \$12,000\.00/);
  assert.doesNotMatch(a, /Life Co/);
  assert.match(E.assetLetterHtml(c, "A1"), /Valley CU[\s\S]*small estate affidavit/);
  assert.match(E.assetLetterHtml(c, "A2"), /named beneficiary/);
  assert.equal(E.assetLetterHtml(c, "A9"), "");
  const e = DeadlineRules.list(c, { now: new Date("2099-01-05T12:00:00Z") }).filter(x => x.kind === "small-estate");
  assert.deepEqual(e.map(x => x.due), ["2099-02-10"]);
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "my mom passed away and I need to close her bank account, small estate" } }).id, "estate");
});
