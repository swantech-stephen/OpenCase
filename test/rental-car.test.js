const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/rental-car");
const DeadlineRules = require("../modules/deadline-rules");

test("validation", () => {
  const c = {};
  assert.ok(R.set(c, { returnedOn: "Monday" }).error);
  assert.ok(R.set(c, { state: "Iowa" }).error);
  assert.ok(R.set(c, { returnedHow: "teleport" }).error);
  assert.ok(R.set(c, { pickedUpOn: "2099-01-10", returnedOn: "2099-01-05" }).error);
  assert.ok(R.addCharge(c, { kind: "vibes", amount: "5" }).error);
  assert.ok(R.addCharge(c, { kind: "repair" }).error);
  assert.ok(R.removeCharge(c, "x").error);
});

test("charges, totals and what to ask for", () => {
  const c = {};
  R.set(c, { company: "ZipRent", returnedHow: "afterhours" });
  R.addCharge(c, { kind: "repair", amount: "$800", agree: true });
  const lou = R.addCharge(c, { kind: "lossofuse", amount: 350, desc: "6 days" });
  R.addCharge(c, { kind: "diminished", amount: "400" });
  assert.deepStrictEqual(R.totals(c), { billed: 155000, agreed: 80000, disputed: 75000 });
  const w = R.warnings(c);
  assert.ok(w.some(x => x.includes("No one checked the car")));
  assert.ok(w.some(x => x.includes("fleet utilization logs")));
  assert.ok(w.some(x => x.includes("Diminished value")));
  assert.ok(w.some(x => x.includes("Disputed: $750.00 of $1,550.00")));
  assert.ok(w.includes("Information, not legal advice."));
  const d = R.disputeHtml(c, { name: "Pat" });
  assert.ok(d.includes("Loss of use (6 days): $350.00") && d.includes("fleet utilization logs") && !d.includes("Repair: $800.00") && d.includes("No employee inspected"));
  assert.ok(R.removeCharge(c, lou.charge.id).removed);
  assert.strictEqual(R.read(c).charges.length, 2);
});

test("card windows and deadlines", () => {
  const c = {};
  R.set(c, { company: "Zip <Rent>", returnedOn: "2099-01-10", cardBenefit: true, chargedOn: "2099-02-01" });
  assert.deepStrictEqual(R.dates(c), { cardDisputeBy: "2099-04-02", benefitBy: "2099-02-24" });
  assert.deepStrictEqual(R.deadlineEntries(c, { today: "2099-02-02" }).map(x => x.id), ["rnt-benefit", "rnt-card"]);
  assert.ok(DeadlineRules.list(c, { now: "2099-02-02" }).some(x => x.id === "rnt-card"));
  R.set(c, { benefitClaimOn: "2099-02-03", disputedOn: "2099-02-03" });
  assert.deepStrictEqual(R.deadlineEntries(c, { today: "2099-02-04" }), []);
  assert.ok(R.benefitHtml(c).includes("Zip &lt;Rent&gt;") && R.benefitHtml(c).includes("declined"));
});
