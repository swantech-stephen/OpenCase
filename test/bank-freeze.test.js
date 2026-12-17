const test = require("node:test");
const assert = require("node:assert");
const B = require("../modules/bank-freeze");
const DeadlineRules = require("../modules/deadline-rules");

test("validation", () => {
  const c = {};
  assert.ok(B.set(c, { frozenOn: "today" }).error);
  assert.ok(B.set(c, { state: "Texas" }).error);
  assert.ok(B.set(c, { kind: "piggy" }).error);
  assert.ok(B.set(c, { action: "ate" }).error);
  assert.ok(B.set(c, { cause: "aliens" }).error);
  assert.ok(B.set(c, { charter: "pirate" }).error);
  assert.ok(B.addBounced(c, { date: "x", payee: "Rent" }).error);
  assert.ok(B.addBounced(c, { date: "2099-01-01" }).error);
  assert.ok(B.removeBounced(c, "x").error);
});

test("regulator follows the kind of institution", () => {
  const c = {};
  const keys = () => B.regulators(c).map(r => r.key);
  assert.deepStrictEqual(keys(), ["find", "cfpb"]);
  B.set(c, { charter: "national" }); assert.deepStrictEqual(keys(), ["occ", "cfpb"]);
  B.set(c, { charter: "state" }); assert.deepStrictEqual(keys(), ["fdic", "cfpb"]);
  B.set(c, { kind: "creditunion", charter: "federal" }); assert.deepStrictEqual(keys(), ["ncua", "cfpb"]);
  B.set(c, { charter: "state" }); assert.deepStrictEqual(keys(), ["statecu", "cfpb"]);
  B.set(c, { kind: "app", charter: "" }); assert.deepStrictEqual(keys(), ["state", "cfpb"]);
});

test("causes, benefits, bounced payments, drafts and the reminder", () => {
  const c = {};
  B.set(c, { bank: "First <National>", charter: "national", action: "closed", frozenOn: "2099-01-01", balance: 2300, benefits: true, cause: "closure", account: "1234" });
  const r = B.addBounced(c, { date: "2099-01-03", payee: "Landlord", amount: "900", fee: "35" });
  B.addBounced(c, { date: "2099-01-02", payee: "Car", amount: 300, fee: 30 });
  assert.deepStrictEqual(B.totals(c), { held: 230000, bounced: 120000, fees: 6500 });
  let w = B.warnings(c, { today: "2099-01-05" });
  assert.ok(w.some(x => x.includes("31 C.F.R. Part 212")));
  assert.ok(w.some(x => x.includes("remaining balance by check")));
  assert.ok(w.some(x => x.includes("$65.00")));
  assert.ok(w.includes("Information, not legal advice."));
  B.set(c, { cause: "garnish" });
  assert.ok(B.warnings(c).some(x => x.includes("My money was garnished")));
  const rel = B.releaseHtml(c, { name: "Pat" });
  assert.ok(rel.includes("First &lt;National&gt;") && rel.includes("$2,300.00") && rel.includes("closed my account") && rel.includes("Landlord") && rel.includes("federal benefits"));
  assert.ok(B.complaintHtml(c).includes("Comptroller of the Currency"));
  B.set(c, { releaseAskedOn: "2099-01-05" });
  assert.ok(DeadlineRules.list(c, { now: "2099-01-06" }).some(x => x.id === "bfz-follow" && x.due === "2099-01-19"));
  assert.ok(B.warnings(c, { today: "2099-01-20" }).some(x => x.includes("two weeks")));
  B.set(c, { complaintOn: "2099-01-20" });
  assert.deepStrictEqual(B.deadlineEntries(c, { today: "2099-01-06" }), []);
  assert.ok(B.removeBounced(c, r.bounced.id).removed);
});
