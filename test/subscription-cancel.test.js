const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/subscription-cancel");
const DeadlineRules = require("../modules/deadline-rules");

test("validation, and charges after the first attempt", () => {
  const c = {};
  assert.ok(S.set(c, { period: "daily" }).error);
  assert.ok(S.set(c, { state: "California" }).error);
  assert.ok(S.addCharge(c, { date: "2099-01-01" }).error);
  assert.ok(S.addAttempt(c, { date: "soon" }).error);
  assert.ok(S.addAttempt(c, { date: "2099-01-01", method: "pigeon" }).error);
  assert.ok(S.remove(c, "charges", "nope").error);
  ["2099-01-01", "2099-02-01", "2099-03-01"].forEach(d => S.addCharge(c, { date: d, amount: "39.99" }));
  S.addAttempt(c, { date: "2099-01-15", method: "phone" });
  const a = S.account(c, { today: "2099-03-05" });
  assert.deepStrictEqual([a.total, a.afterTotal, a.afterCount, a.openCount], [11997, 7998, 2, 2]);
  assert.strictEqual(a.rows[1].disputeBy, "2099-04-02");
  assert.strictEqual(S.account(c, { today: "2099-04-15" }).openCount, 1);
});

test("state law warnings and deadlines", () => {
  const c = {};
  S.set(c, { company: "FitCo", state: "ca", signupMethod: "online", renewalNotice: "no" });
  S.addAttempt(c, { date: "2099-01-15", method: "phone" });
  S.addCharge(c, { date: "2099-02-01", amount: "40" });
  const w = S.warnings(c, { today: "2099-02-05" }).join(" ");
  assert.match(w, /cancel online/);
  assert.match(w, /Cal\. Bus\. & Prof\. Code/);
  assert.match(w, /by phone with no confirmation/);
  assert.match(w, /Information, not legal advice/);
  assert.ok(DeadlineRules.list(c, { now: "2099-02-05" }).some(d => d.id.startsWith("sbc-")));
  S.set(c, { state: "ZZ" });
  assert.match(S.warnings(c, { today: "2099-02-05" }).join(" "), /No automatic renewal law for ZZ/);
});

test("drafts list the attempts and the charges", () => {
  const c = {};
  S.set(c, { company: "StreamCo", plan: "Premium" });
  S.addAttempt(c, { date: "2099-01-15", method: "email", confirmation: "A1" });
  S.addCharge(c, { date: "2099-02-01", amount: "15" });
  assert.match(S.cancelHtml(c, { name: "Pat" }), /confirmation A1/);
  assert.match(S.disputeHtml(c), /\$15\.00/);
  assert.match(S.complaintHtml(c, { to: "ftc" }), /Federal Trade Commission/);
  assert.match(S.complaintHtml(c, {}), /attorney general/i);
});
