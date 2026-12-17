const test = require("node:test");
const assert = require("node:assert");
const StayAppeal = require("../modules/stay-appeal");
const DeadlineRules = require("../modules/deadline-rules");

test("reads the judgment, estimates the bond, and the 30-day pause", () => {
  const c = { judgment: { amount: 1000000, costs: 50000, enteredOn: "2026-03-01", rate: 4 } };
  const s = StayAppeal.state(c);
  assert.strictEqual(s.judgmentOn, "2026-03-01");
  assert.strictEqual(s.amount, 1000000);
  const b = StayAppeal.bondEstimate(c);
  assert.strictEqual(b.interest, 60000);
  assert.strictEqual(b.total, 1110000);
  assert.strictEqual(StayAppeal.autoStayEnds(c, { law: "US" }), "2026-03-31");
  assert.ok(StayAppeal.warnings(c, { law: "US", today: "2026-03-10" }).some(w => /can't collect until March 31, 2026/.test(w)));
  assert.ok(StayAppeal.warnings(c, { law: "US", today: "2026-04-10" }).some(w => /ended on March 31, 2026/.test(w)));
  assert.deepStrictEqual(DeadlineRules.list({ ...c, stay: s }, { now: "2026-03-10" }).filter(e => e.kind === "stay").map(e => e.due), ["2026-03-31"]);
});

test("Georgia: paying costs makes the appeal a stay; the creditor can ask for a bond", () => {
  const c = {};
  StayAppeal.set(c, { judgmentOn: "2026-03-01", amount: "$2,500", security: "none" });
  let w = StayAppeal.warnings(c, { law: "GA", today: "2026-03-02" });
  assert.ok(w.some(x => /pay the trial court's costs/.test(x)));
  assert.ok(w.some(x => /without a bond is the exception/.test(x)));
  StayAppeal.set(c, { costsPaidOn: "2026-03-05" });
  w = StayAppeal.warnings(c, { law: "GA", today: "2026-03-20" });
  assert.ok(!w.some(x => /automatic pause/.test(x)));
  StayAppeal.set(c, { side: "creditor" });
  assert.ok(StayAppeal.warnings(c, { law: "GA" }).some(x => /require a supersedeas bond/.test(x)));
});

test("motions: bond, no bond, and the creditor's motion for a bond", () => {
  const c = {};
  StayAppeal.set(c, { judgmentOn: "2026-03-01", amount: "10000", rate: 5, months: 12 });
  assert.match(StayAppeal.motionHtml(c, { law: "US" }), /supersedeas bond of \$10,500\.00.*62\(b\)|62\(b\).*supersedeas bond of \$10,500\.00/s);
  StayAppeal.set(c, { security: "none", reasons: ["I own my home outright."] });
  assert.match(StayAppeal.motionHtml(c, { law: "US" }), /without a bond.*Dillon.*1\. I own my home outright/s);
  StayAppeal.set(c, { side: "creditor" });
  assert.match(StayAppeal.motionHtml(c, { law: "GA", role: "Plaintiff" }), /no less than \$10,500\.00/);
});
