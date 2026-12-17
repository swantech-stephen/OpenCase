const test = require("node:test");
const assert = require("node:assert");
const W = require("../modules/writ-petition");

test("no ruling: request first, delay, appeal warning, forum", () => {
  const c = {};
  assert.strictEqual(W.state(c).problem, "noRuling");
  assert.ok(!("writ" in c));
  W.set(c, { what: "Plaintiff's motion to compel", pendingSince: "2026-01-02", appeal: "no" });
  let w = W.warnings(c, { today: "2026-09-01" });
  assert.ok(w.some(x => /waiting 242 days/.test(x)));
  assert.ok(w.some(x => /request for a ruling/.test(x)));
  assert.ok(w.some(x => /28 U\.S\.C\. § 476/.test(x)));
  assert.ok(w.some(x => /court of appeals.*Fed\. R\. App\. P\. 21/.test(x)));
  assert.ok(!W.warnings(c, { law: "GA", today: "2026-09-01" }).some(x => /476/.test(x)));
  assert.ok(W.warnings(c, { law: "GA" }).some(x => /superior court \(O\.C\.G\.A\. § 9-6-20\)/.test(x)));
  W.set(c, { appeal: "yes" });
  assert.ok(W.warnings(c).some(x => /isn't a substitute for an appeal/.test(x)));
  assert.match(W.requestHtml(c, { party: "Plaintiff" }), /Plaintiff&#39;s motion to compel, filed January 2, 2026, is fully briefed/);
  assert.match(W.petitionHtml(c, { party: "Petitioner" }), /writ of mandamus directing the respondent judge to rule/);
});

test("official and prohibition", () => {
  const c = {};
  W.set(c, { problem: "official", what: "issue the permit" });
  assert.strictEqual(W.forum(c).rule, "28 U.S.C. § 1361");
  assert.ok(W.warnings(c).some(x => /demand in writing/.test(x)));
  W.set(c, { problem: "noPower", appeal: "no" });
  assert.strictEqual(W.kind(W.state(c)), "prohibition");
  assert.strictEqual(W.forum(c, { law: "GA" }).rule, "O.C.G.A. § 9-6-40");
  const h = W.petitionHtml(c);
  assert.match(h, /writ of prohibition/);
  assert.match(h, /No appeal lies/);
});
