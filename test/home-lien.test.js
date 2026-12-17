const test = require("node:test");
const assert = require("node:assert");
const H = require("../modules/home-lien");
const DeadlineRules = require("../modules/deadline-rules");

test("validation", () => {
  const c = {};
  assert.ok(H.set(c, { recordedOn: "spring" }).error);
  assert.ok(H.set(c, { state: "Florida" }).error);
  assert.ok(H.set(c, { role: "landlord" }).error);
  assert.ok(H.set(c, { prelimNotice: "maybe" }).error);
  assert.ok(H.addPayment(c, { date: "x", amount: "5" }).error);
  assert.ok(H.addPayment(c, { date: "2099-01-01" }).error);
  assert.ok(H.addPayment(c, { date: "2099-01-01", amount: "5", waiver: "partial" }).error);
  assert.ok(H.removePayment(c, "x").error);
});

test("state table and entered numbers", () => {
  const c = {};
  H.set(c, { state: "CA", lastWorkOn: "2099-01-01", recordedOn: "2099-03-01" });
  assert.deepStrictEqual([H.dates(c).recordBy, H.dates(c).enforceBy], ["2099-04-01", "2099-05-30"]);
  H.set(c, { state: "NY" });
  assert.strictEqual(H.dates(c).recordBy, "2099-05-01");
  H.set(c, { singleFamily: false });
  assert.strictEqual(H.dates(c).recordBy, "2099-09-01");
  H.set(c, { state: "OH" });
  assert.deepStrictEqual([H.dates(c).recordBy, H.dates(c).enforceBy, H.dates(c).known], ["", "", false]);
  assert.ok(H.warnings(c).some(w => w.includes("doesn't have OH")));
  H.set(c, { recordDays: "75", enforceDays: "180" });
  assert.deepStrictEqual([H.dates(c).recordBy, H.dates(c).enforceBy], ["2099-03-17", "2099-08-28"]);
});

test("late, expired, no notice and waivers", () => {
  const c = {};
  H.set(c, { claimant: "ABC <Supply>", role: "supplier", state: "GA", lastWorkOn: "2099-01-01", recordedOn: "2099-04-15", prelimNotice: "no", amount: "4200", address: "1 Elm St" });
  const pay = H.addPayment(c, { date: "2099-01-05", to: "BuildCo", amount: 10000, waiver: "unconditional" });
  H.addPayment(c, { date: "2098-12-01", to: "BuildCo", amount: "2,000" });
  assert.deepStrictEqual(H.payments(c), { paid: 1200000, waived: 1000000 });
  const w = H.warnings(c, { today: "2100-05-01" });
  assert.ok(w.some(x => x.includes("after the last day to record (2099-04-01)")));
  assert.ok(w.some(x => x.includes("ran out 2100-04-15")));
  assert.ok(w.some(x => x.includes("no preliminary notice")));
  assert.ok(w.some(x => x.includes("unconditional waiver")));
  assert.ok(w.includes("Information, not legal advice."));
  const r = H.releaseHtml(c, { name: "Pat", today: "2100-05-01" });
  assert.ok(r.includes("ABC &lt;Supply&gt;") && r.includes("recorded after the last day") && r.includes("no suit was filed") && r.includes("$4,200.00"));
  assert.ok(H.waiverHtml(c).includes("unconditional lien waiver"));
  assert.ok(DeadlineRules.list(c, { now: "2099-05-01" }).some(x => x.id === "hln-enforce" && x.due === "2100-04-15"));
  H.set(c, { suedOn: "2099-06-01" });
  assert.deepStrictEqual(H.deadlineEntries(c, { today: "2099-07-01" }), []);
  assert.ok(H.removePayment(c, pay.payment.id).removed);
});
