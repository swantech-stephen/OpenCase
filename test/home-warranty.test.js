const test = require("node:test");
const assert = require("node:assert");
const H = require("../modules/home-warranty");
const DeadlineRules = require("../modules/deadline-rules");

test("contract, claims, totals and warnings", () => {
  const c = {};
  assert.ok(H.set(c, { startedOn: "May 1" }).error);
  assert.ok(H.set(c, { responseDays: "0" }).error);
  assert.ok(H.addClaim(c, { item: "" }).error);
  assert.ok(H.addClaim(c, { item: "AC", status: "lost" }).error);
  assert.ok(H.addClaim(c, { item: "AC", reason: "vibes" }).error);
  assert.match(H.warnings(c).join(" "), /Add each claim/);
  H.set(c, { company: "HomeShield", fee: "125", endsOn: "2027-06-30" });
  H.addClaim(c, { item: "Water heater", filedOn: "2027-05-10", status: "denied", reason: "maintenance", fee: "125", cost: "1800" });
  const first = H.addClaim(c, { item: "Air conditioner", filedOn: "2027-04-01", status: "cashout", reason: "preexisting", fee: "125", cost: "6200", paid: "900" });
  assert.strictEqual(first.item.id, "C2");
  assert.deepStrictEqual(H.read(c).claims.map(x => x.id), ["C2", "C1"]);
  assert.ok(H.updateClaim(c, "C9", { status: "paid" }).error);
  H.addClaim(c, { item: "Dishwasher", status: "paid", cost: "400", paid: "400", fee: "125" });
  const A = H.analysis(c);
  assert.deepStrictEqual([A.disputed, A.owed, A.fees], [2, 710000, 37500]);
  const w = H.warnings(c, { today: "2027-06-15" }).join(" ");
  assert.match(w, /pre-existing condition denial/); assert.match(w, /maintenance records|receipts/); assert.match(w, /independent licensed contractor/);
  assert.match(w, /Appeal in writing/); assert.match(w, /contract ends 2027-06-30/); assert.match(w, /\$7,100\.00 is in dispute/); assert.match(w, /Information, not legal advice\.$/);
  H.updateClaim(c, "C1", { status: "paid", paid: "1800" });
  assert.strictEqual(H.analysis(c).owed, 530000);
  assert.ok(H.removeClaim(c, "C3").removed);
});

test("deadlines and drafts", () => {
  const c = {};
  H.set(c, { company: "Shield <Co>", contractNo: "HW-9", startedOn: "2026-07-01", endsOn: "2027-06-30", appealSentOn: "2027-05-01", responseDays: "20", regulator: "State Insurance Dept", premium: "600", fee: "100" });
  H.addClaim(c, { item: "Furnace", filedOn: "2027-01-05", status: "denied", reason: "preexisting", cost: "4000", fee: "100", note: "Inspection in 2026 found it working" });
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "home-warranty").map(e => [e.id, e.due]).sort(), [["hwc-answer", "2027-05-21"], ["hwc-ends", "2027-06-30"]]);
  assert.match(H.warnings(c, { today: "2027-05-22" }).join(" "), /No answer by 2027-05-21.*State Insurance Dept/);
  const a = H.appealHtml(c, { today: "2027-05-01" });
  assert.match(a, /Shield &lt;Co&gt;/); assert.match(a, /HW-9/); assert.match(a, /Furnace/); assert.match(a, /pre-existing condition/); assert.match(a, /technician's report/); assert.match(a, /Inspection in 2026/); assert.match(a, /within 20 days/);
  assert.match(H.reimburseHtml(c, { today: "2027-05-01" }), /\$4,000\.00 .*May 15, 2027/s);
  const cp = H.complaintHtml(c, { today: "2027-06-01" });
  assert.match(cp, /State Insurance Dept/); assert.match(cp, /premium \$600\.00/); assert.match(cp, /I have had no answer/);
  H.set(c, { answerOn: "2027-05-15", endsOn: "" });
  assert.strictEqual(DeadlineRules.list(c).filter(e => e.kind === "home-warranty").length, 0);
});
