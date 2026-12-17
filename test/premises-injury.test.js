const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/premises-injury");
const DeadlineRules = require("../modules/deadline-rules");

test("validation, losses and totals", () => {
  const c = {};
  assert.ok(P.set(c, { date: "5/3/2099" }).error);
  assert.ok(P.set(c, { kind: "car" }).error);
  assert.ok(P.set(c, { ownerKind: "alien" }).error);
  assert.ok(P.addLoss(c, { kind: "medical", amount: "" }).error);
  assert.ok(P.addWitness(c, {}).error);
  P.addLoss(c, { kind: "medical", amount: "1,200.50" });
  P.addLoss(c, { kind: "medical", amount: "300" });
  const w = P.addLoss(c, { kind: "wages", amount: "500" }).loss;
  assert.strictEqual(P.totals(c).total, 200050);
  assert.strictEqual(P.totals(c).byKind.medical, 150050);
  P.remove(c, "losses", w.id);
  assert.strictEqual(P.totals(c).total, 150050);
  assert.ok(P.remove(c, "pets", "x").error);
});

test("time limit, dog-bite rule and warnings", () => {
  const c = {};
  P.set(c, { kind: "dog", state: "CA", date: "2099-01-10", dogOwner: "Sam" });
  const d = P.dates(c);
  assert.strictEqual(d.years, 2);
  assert.strictEqual(d.limitBy, "2101-01-10");
  assert.strictEqual(P.dogRule(c).rule, "strict");
  const w = P.warnings(c, { today: "2099-01-11" }).join(" ");
  assert.match(w, /Cal\. Civ\. Code § 3342/);
  assert.match(w, /animal control/);
  assert.match(w, /not legal advice/);
  P.set(c, { state: "TX" });
  assert.strictEqual(P.dogRule(c).rule, "one-bite");
  P.set(c, { kind: "fall", ownerKind: "government" });
  assert.match(P.warnings(c, { today: "2099-01-11" }).join(" "), /notice of claim first/);
  P.set(c, { status: "offered", offer: "100" });
  P.addLoss(c, { kind: "medical", amount: "900" });
  assert.match(P.warnings(c, { today: "2099-01-11" }).join(" "), /\$100\.00/);
});

test("drafts and deadlines", () => {
  const c = {};
  P.set(c, { kind: "fall", state: "GA", date: "2099-01-10", place: "Example Market", owner: "Example Market LLC", hazard: "a puddle with no sign", demandSentOn: "2099-03-01", demandDays: "30" });
  P.addLoss(c, { kind: "medical", amount: "2500" });
  assert.match(P.noticeHtml(c, { name: "Pat" }), /a puddle with no sign/);
  assert.match(P.preserveHtml(c, { name: "Pat" }), /Example Market/);
  assert.match(P.demandHtml(c, { name: "Pat" }), /\$2,500\.00/);
  const ids = DeadlineRules.list(c, { now: "2099-03-02" }).map(x => x.id);
  assert.ok(ids.includes("pmi-limit") && ids.includes("pmi-demand"));
  P.set(c, { status: "paid" });
  assert.ok(!DeadlineRules.list(c, { now: "2099-03-02" }).some(x => x.id.startsWith("pmi-")));
});
