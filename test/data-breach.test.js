const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/data-breach");
const DeadlineRules = require("../modules/deadline-rules");

test("breaches: add, update, bad input, and the steps for their data", () => {
  const c = {};
  assert.ok(D.addBreach(c, {}).error);
  assert.ok(D.addBreach(c, { company: "X", data: ["dna"] }).error);
  assert.ok(D.addBreach(c, { company: "X", noticeOn: "March 1" }).error);
  assert.strictEqual(D.stepsFor(c).length, 0);
  const b = D.addBreach(c, { company: "MegaRetail", noticeOn: "2026-03-01", data: ["card", "card"] }).breach;
  assert.deepStrictEqual(b.data, ["card"]);
  assert.deepStrictEqual(D.stepsFor(c).map(s => s.key), ["reports", "card", "phishing"]);
  assert.ok(D.updateBreach(c, b.id, { data: ["ssn", "login"] }).breach);
  const keys = D.stepsFor(c).map(s => s.key);
  assert.ok(["freeze", "alert", "ippin", "passwords", "twoStep"].every(k => keys.includes(k)));
  assert.ok(!keys.includes("card"));
  assert.ok(D.setStep(c, "freeze", "2026-03-02").steps.freeze);
  assert.ok(D.setStep(c, "teleport", "2026-03-02").error);
  assert.ok(D.setStep(c, "alert", "soon").error);
  assert.strictEqual(D.stepsFor(c).find(s => s.key === "freeze").doneOn, "2026-03-02");
  D.setStep(c, "freeze", "");
  assert.strictEqual(D.stepsFor(c).find(s => s.key === "freeze").doneOn, "");
  assert.ok(D.updateBreach(c, b.id, { company: "" }).error);
  assert.ok(D.updateBreach(c, "nope", {}).error);
  const W = D.warnings(c);
  assert.ok(W.some(w => w.startsWith("Steps not done yet")));
  assert.ok(W.pop().includes("not legal advice"));
});

test("dates, deadlines, harm log and drafts", () => {
  const c = {};
  const b = D.addBreach(c, { company: "MegaRetail", noticeOn: "2026-03-01", data: ["ssn"], enrollBy: "2026-06-01", claimBy: "2027-01-15", optOutBy: "2026-12-01" }).breach;
  const other = D.addBreach(c, { company: "Clinic", data: ["health"] }).breach;
  assert.deepStrictEqual(D.dates(c).map(d => d.key), ["enrollBy", "optOutBy", "claimBy"]);
  D.updateBreach(c, b.id, { enrolledOn: "2026-03-10" });
  assert.deepStrictEqual(D.dates(c).map(d => d.key), ["optOutBy", "claimBy"]);
  assert.ok(DeadlineRules.list(c, { now: "2026-04-01" }).some(e => e.id === `dbn-claimBy-${b.id}` && e.due === "2027-01-15"));
  assert.ok(D.warnings(c, { today: "2026-12-05" }).some(w => w.includes("opt out of the settlement") && w.includes("has passed")));
  assert.ok(D.addHarm(c, { amount: 5 }).error);
  assert.ok(D.addHarm(c, { what: "x", breachId: "nope" }).error);
  D.addHarm(c, { what: "Fraud charge", amount: "120.50", date: "2026-03-05", breachId: b.id });
  D.addHarm(c, { what: "Calls to the bank", hours: "1.6" });
  const h = D.addHarm(c, { what: "Insurer calls", hours: 2, breachId: other.id }).harm;
  assert.deepStrictEqual(D.totals(c), { losses: 12050, hours: 3.5, entries: 3 });   // 1.6 rounds to 1.5 (quarter hours)
  assert.deepStrictEqual(D.totals(c, b.id), { losses: 12050, hours: 1.5, entries: 2 });
  const harm = D.harmHtml(c, b.id, { name: "Sam" });
  assert.ok(harm.includes("MegaRetail") && harm.includes("$120.50") && !harm.includes("Insurer calls"));
  const req = D.requestHtml(c, b.id);
  assert.ok(req.includes("March 1, 2026") && req.includes("social security number"));
  assert.ok(D.removeBreach(c, other.id).removed);
  assert.strictEqual(D.read(c).harm.find(x => x.id === h.id).breachId, "");
  assert.ok(D.removeHarm(c, h.id).removed);
  assert.ok(D.removeHarm(c, h.id).error);
});
