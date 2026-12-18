const test = require("node:test");
const assert = require("node:assert");
const B = require("../modules/bail-refund");
const DeadlineRules = require("../modules/deadline-rules");

test("cash bail: expected refund, follow-up, third-party payer, short refund", () => {
  const c = {};
  assert.ok(B.set(c, { kind: "gold" }).error);
  assert.ok(B.set(c, { outcome: "meh" }).error);
  assert.ok(B.set(c, { paidOn: "Monday" }).error);
  B.set(c, { kind: "cash", defendant: "Sam Lee", paidBy: "Ana Lee", amount: "2,500", caseNumber: "CR-1" });
  let w = B.warnings(c).join(" ");
  assert.match(w, /held until the case ends/); assert.match(w, /Ana Lee paid the bail/); assert.match(w, /receipt/); assert.match(w, /Information, not legal advice\.$/);
  assert.strictEqual(B.analysis(c).refundFollowUp, "");
  B.set(c, { outcome: "dismissed", outcomeOn: "2027-04-01", deductions: "300" });
  assert.deepStrictEqual([B.analysis(c).expected, B.analysis(c).refundFollowUp], [220000, "2027-05-01"]);
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "bail-refund").map(e => [e.id, e.due]), [["bal-refund", "2027-05-01"]]);
  assert.match(B.warnings(c, { today: "2027-05-02" }).join(" "), /No refund by 2027-05-01/);
  B.set(c, { refundGotOn: "2027-04-20", refundAmount: "2000" });
  assert.strictEqual(B.analysis(c).short, 20000);
  assert.match(B.warnings(c).join(" "), /\$200\.00 less than expected/);
  assert.ok(!DeadlineRules.list(c).some(e => e.kind === "bail-refund"));
  const h = B.refundHtml(c, { today: "2027-04-02" });
  assert.match(h, /Sam Lee, case CR-1/); assert.match(h, /refunded to Ana Lee/); assert.match(h, /dismissed/);
});

test("bail bond: collateral, deadlines, missed court, drafts", () => {
  const c = {};
  B.set(c, { kind: "surety", defendant: "Jo <B>", bondCompany: "Quick Bail", state: "tx", outcome: "acquitted", exoneratedOn: "2027-05-01", receipt: "B-9" });
  assert.ok(B.addCollateral(c, { what: " " }).error);
  B.addCollateral(c, { what: "Car title", value: "8000" });
  B.addCollateral(c, { what: "Ring", value: "500", returnedOn: "2027-05-03" });
  let w = B.warnings(c).join(" ");
  assert.match(w, /premium/); assert.match(w, /Still held: C1/); assert.doesNotMatch(w, /receipt/);
  B.set(c, { collateralAskedOn: "2027-05-05", responseDays: "10" });
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "bail-refund").map(e => [e.id, e.due]), [["bal-collateral", "2027-05-15"]]);
  assert.match(B.warnings(c, { today: "2027-05-16" }).join(" "), /insurance department/);
  const col = B.collateralHtml(c, { today: "2027-05-05" });
  assert.match(col, /Car title \(\$8,000\.00\)/); assert.doesNotMatch(col, /Ring/); assert.match(col, /Jo &lt;B&gt;/);
  assert.match(B.complaintHtml(c, {}), /TX Department of Insurance/);
  B.updateCollateral(c, "C1", { returnedOn: "2027-05-10" });
  assert.deepStrictEqual(B.analysis(c).held, []);
  assert.ok(B.updateCollateral(c, "C9", {}).error);
  B.set(c, { outcome: "missed" });
  assert.match(B.warnings(c).join(" "), /forfeited/);
  B.set(c, { kind: "property" });
  assert.match(B.warnings(c).join(" "), /release of lien/);
});
