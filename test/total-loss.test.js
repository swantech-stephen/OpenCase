const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/total-loss");
const DeadlineRules = require("../modules/deadline-rules");

test("claim, comparables, report errors and validation", () => {
  const c = {};
  assert.ok(T.set(c, { lossOn: "June 1" }).error);
  assert.ok(T.set(c, { taxRate: "abc" }).error);
  assert.ok(T.set(c, { state: "Texas" }).error);
  T.set(c, { insurer: "Acme Mutual", offer: "14,000", deductible: "500", taxRate: "6.25%", fees: "150", mileage: "40,000", state: "tx", taxIncluded: "false" });
  const r = T.read(c);
  assert.deepStrictEqual([r.offer, r.deductible, r.taxRate, r.fees, r.mileage, r.state, r.taxIncluded], [1400000, 50000, 6.25, 15000, 40000, "TX", false]);
  assert.ok(T.addComp(c, { desc: "x" }).error);
  assert.strictEqual(T.addComp(c, { desc: "A", price: "16000", mileage: "38000" }).comp.id, "C1");
  assert.ok(T.updateComp(c, "C1", { price: "0" }).error);
  assert.ok(T.addError(c, {}).error);
  const e = T.addError(c, { what: "Wrong trim", theirs: "LX", actual: "EX-L" }).error_item;
  assert.strictEqual(e.id, "E1");
  T.attachDocs(c, "E1", ["u1", "u1"]);
  assert.deepStrictEqual(T.read(c).errors[0].docs, ["u1"]);
  assert.strictEqual(T.tagOf(e), "total-loss-E1");
  assert.ok(T.removeComp(c, "C9").error && T.removeError(c, "E9").error && T.attachDocs(c, "E9", []).error);
});

test("analysis, warnings, drafts and deadlines", () => {
  const c = {}, today = "2026-12-17";
  T.set(c, { insurer: "Acme Mutual", claimNo: "CL-9", year: "2021", make: "Honda", model: "CR-V", trim: "EX-L", mileage: "40000", lossOn: "2026-11-01", offerOn: "2026-11-20",
    offer: "14000", deductible: "500", taxRate: "6", fees: "150", loanPayoff: "15000", respondBy: "2026-12-30", counterSentOn: "2026-11-10" });
  T.addComp(c, { desc: "A", price: "16000", mileage: "39000" });
  T.addComp(c, { desc: "B", price: "15000", mileage: "60000", listedOn: "2026-06-01" });
  T.addComp(c, { desc: "C", price: "17000", mileage: "41000" });
  T.addError(c, { what: "Missing tech package" });
  const A = T.analysis(c);
  assert.deepStrictEqual([A.median, A.gap, A.gapPct, A.tax, A.fees, A.ask, A.underwater], [1600000, 200000, 14.3, 96000, 15000, 1661000, 150000]);
  const W = T.warnings(c, { today });
  assert.ok(W.some(w => w.startsWith("Your comparables' median is $16,000.00, $2,000.00 (14.3%) above")));
  assert.ok(W.some(w => w.startsWith("C2 (B): 60,000 miles is more than 25% off")));
  assert.ok(W.some(w => w.startsWith("C2: listed more than 90 days")));
  assert.ok(W.some(w => w.startsWith("Missing tech package: add proof")));
  assert.ok(W.some(w => w.startsWith("The insurer asked for an answer by 2026-12-30 (13 days left)")));
  assert.ok(W.some(w => w.startsWith("No settlement 37 days after")));
  assert.ok(W.some(w => w.startsWith("You owe $1,500.00 more")));
  assert.ok(W.pop().includes("not legal advice"));
  T.set(c, { taxIncluded: true });
  assert.strictEqual(T.analysis(c).ask, 1565000);
  const counter = T.counterHtml(c, { today, name: "Pat" });
  assert.ok(counter.includes("2021 Honda CR-V EX-L") && counter.includes("$16,000.00") && counter.includes("Missing tech package"));
  assert.ok(T.appraisalHtml(c, { today }).includes("demand appraisal"));
  assert.ok(T.complaintHtml(c, { today }).includes("Department of Insurance"));
  const listed = DeadlineRules.list(c, { now: new Date("2026-12-17T12:00:00Z") }).filter(e => e.kind === "total-loss");
  assert.deepStrictEqual(listed.map(e => e.id).sort(), ["tlv-follow", "tlv-respond"]);
  T.set(c, { settledOn: "2026-12-16" });
  assert.strictEqual(T.deadlineEntries(c, { today }).length, 0);
});
