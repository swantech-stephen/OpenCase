// Car accident property damage (#855): record, damages, time limit, warnings, drafts and deadlines.
const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/car-accident");
const DeadlineRules = require("../modules/deadline-rules");

test("record, damages and witnesses", () => {
  const c = {};
  assert.equal(C.read(c).demandDays, 30);
  assert.equal(c.carAccident, undefined, "reading doesn't add the record");
  assert.match(C.set(c, { date: "last week" }).error, /YYYY-MM-DD/);
  assert.match(C.set(c, { status: "maybe" }).error, /open/);
  C.set(c, { date: "2026-06-01", state: "ga", otherDriver: "J. Smith", otherInsurer: "Acme Mutual", injured: "on" });
  assert.equal(C.read(c).state, "GA");
  assert.equal(C.read(c).injured, true);
  assert.match(C.addDamage(c, { kind: "repair" }).error, /amount/);
  C.addDamage(c, { kind: "repair", amount: "$2,450.00", note: "Main St Body Shop" });
  C.addDamage(c, { kind: "rental", amount: "300" });
  const tow = C.addDamage(c, { kind: "towing", amount: "125.50" }).damage;
  C.set(c, { notes: "saved again" });
  assert.equal(C.totals(c).total, 287550, "amounts don't grow across saves");
  assert.equal(C.remove(c, "damages", tow.id).removed, tow.id);
  assert.match(C.remove(c, "damages", "nope").error, /No item/);
  assert.equal(C.totals(c).total, 275000);
  assert.match(C.addWitness(c, {}).error, /name/);
  assert.equal(C.addWitness(c, { name: "Ana", contact: "555-0100" }).witness.name, "Ana");
});

test("time limit from the state's table and the demand date", () => {
  const c = { caseInfo: { jurisdiction: "TX" } };
  C.set(c, { date: "2026-06-01", demandSentOn: "2026-12-01", demandDays: "14" });
  const d = C.dates(c);
  assert.equal(d.limitBy, "2028-06-01", "Texas: 2 years, from the case's jurisdiction");
  assert.match(d.cite, /16\.003/);
  assert.equal(d.demandAnswerBy, "2026-12-15");
  C.set(c, { state: "GA" });
  assert.equal(C.dates(c).limitBy, "2030-06-01", "the accident's own state wins: Georgia 4 years");
  assert.deepEqual(C.deadlineEntries(c, { today: "2026-12-10" }).map(e => e.id), ["cwr-limit", "cwr-demand"]);
  assert.ok(DeadlineRules.list(c, { now: "2026-12-10" }).some(e => e.id === "cwr-limit"));
  C.set(c, { status: "paid" });
  assert.deepEqual(C.deadlineEntries(c, { today: "2026-12-10" }), []);
});

test("warnings", () => {
  const c = {};
  assert.ok(C.warnings(c).some(w => /date of the accident/.test(w)));
  C.set(c, { date: "2025-01-10", state: "TX", injured: true, uninsured: true, collision: true, demandSentOn: "2026-10-01", status: "offered", offer: "1000" });
  C.addDamage(c, { kind: "diminished", amount: "1500" });
  C.addDamage(c, { kind: "repair", amount: "2000" });
  const w = C.warnings(c, { today: "2026-12-01" });
  assert.ok(w.some(x => /Only \d+ days left/.test(x)));
  assert.ok(w.some(x => /Injury claims/.test(x)));
  assert.ok(w.some(x => /uninsured motorist/.test(x)));
  assert.ok(w.some(x => /deductible/.test(x)));
  assert.ok(w.some(x => /written appraisal/.test(x)));
  assert.ok(w.some(x => /has passed/.test(x)));
  assert.ok(w.some(x => /\$2,500\.00 less than your damages/.test(x)));
  assert.ok(w.some(x => /not legal advice/.test(x)));
  assert.ok(C.warnings(c, { today: "2027-02-01" }).some(x => /ended 2027-01-10/.test(x)));
});

test("drafts", () => {
  const c = {};
  C.set(c, { date: "2026-06-01", place: "Main St and 5th Ave", reportNumber: "R-99", otherDriver: "J. Smith", otherInsurer: "Acme Mutual", otherClaimNumber: "CL-7", status: "denied" });
  C.addDamage(c, { kind: "repair", amount: "2450" });
  C.addDamage(c, { kind: "rental", amount: "300" });
  const claim = C.claimLetterHtml(c, { name: "Pat Doe", today: "2026-06-05" });
  assert.match(claim, /Acme Mutual/);
  assert.match(claim, /Claim No\. CL-7/);
  assert.match(claim, /June 1, 2026 at Main St and 5th Ave/);
  const demand = C.demandHtml(c, { name: "Pat Doe", today: "2026-07-01" });
  assert.match(demand, /\$2,750\.00 by July 31, 2026/);
  assert.match(demand, /Rental car or loss of use/);
  const sc = C.smallClaimsHtml(c, { name: "Pat Doe" });
  assert.match(sc, /STATEMENT OF CLAIM/);
  assert.match(sc, /the claim was denied/);
  assert.match(sc, /judgment against the defendant for \$2,750\.00/);
});

test("case kind: a car accident, not the user's own insurer", () => {
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "A driver rear-ended me and the other driver's insurer won't pay." } }).id, "caraccident");
  assert.equal(K.suggest({ caseInfo: { summary: "My insurer denied my claim for water damage under my policy." } }).id, "insurance");
});
