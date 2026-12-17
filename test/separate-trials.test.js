const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/separate-trials");

const base = () => ({ counts: [{ id: "c1", title: "Fraud", servedBy: "plaintiff", description: "Punitive damages are sought." }, { id: "c2", title: "Unpaid rent", servedBy: "defendant" }],
  people: [{ id: "a", name: "Ann", role: "Witness" }, { id: "b", name: "Bob", role: "Expert" }, { id: "x", name: "Zed", role: "Counsel" }] });

test("presets build a phase plan with claims and witnesses", () => {
  const c = base();
  assert.ok(S.usePreset(c, "nope").error);
  S.usePreset(c, "counterclaim");
  assert.deepEqual(S.state(c).phases.map(p => p.counts), [["c1"], ["c2"]]);
  assert.deepEqual(S.state(c).phases[0].witnesses, ["a", "b"], "counsel isn't a witness");
  S.usePreset(c, "liability-damages");
  S.toggle(c, "P1", "witnesses", "b", false);
  S.toggle(c, "P2", "counts", "c2", false);
  assert.deepEqual(S.state(c).phases[0].witnesses, ["a"]);
  assert.ok(S.setPhase(c, "P9", {}).error);
  assert.match(S.planText(c), /Phase 2: Damages\nIssues: .*\nClaims: Fraud\nWitnesses: Ann, Bob/);
});

test("warnings and the motion", () => {
  const c = base();
  S.usePreset(c, "punitive");
  const w = S.warnings(c, { law: "GA" }).join(" ");
  assert.match(w, /51-12-5\.1\(d\)/);
  assert.match(w, /Give at least one reason/);
  assert.match(w, /2 witnesses are in more than one phase/);
  S.set(c, { reasons: { prejudice: "Evidence of wealth would color liability." } });
  const html = S.motionHtml(c, { law: "GA", party: "Plaintiff" });
  assert.match(html, /O\.C\.G\.A\. § 9-11-42\(b\)/);
  assert.match(html, /A single trial would cause unfair prejudice: Evidence of wealth would color liability\./);
  assert.ok(S.claimsPunitive(c));
  assert.doesNotMatch(S.motionHtml(c, { law: "US" }), /51-12-5\.1/);
});
