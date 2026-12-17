const test = require("node:test");
const assert = require("node:assert");
const E = require("../modules/expert-challenge");
const X = require("../modules/experts");
const DR = require("../modules/deadline-rules");

const base = () => {
  const c = { people: [], experts: [] };
  X.save(c, { name: "Dr. Quinn Example", side: "theirs", field: "biomechanics", report: "u1", opinions: "The fall caused the injury.\nThe stairs met code." });
  X.save(c, { name: "Our Expert", side: "ours" });
  return c;
};

test("only their experts; add, edit factors, limit to known opinions", () => {
  const c = base();
  assert.deepEqual(E.theirExperts(c).map(x => x.id), ["X1"]);
  assert.match(E.add({ people: [], experts: [] }, {}).error, /Add their expert/);
  assert.match(E.add(c, { expertId: "nope" }).error, /Pick which/);
  const ch = E.add(c, { expertId: "X1" }).challenge;
  assert.equal(ch.id, "EC1");
  E.edit(c, "EC1", { relief: "limit", opinionIds: ["X1-O2", "bogus"], factors: { method: { answer: "weak", note: "No method named." } } });
  E.edit(c, "EC1", { factors: { method: { cite: "Report p. 4" }, peer: { answer: "ok" } } });
  const v = E.find(c, "EC1");
  assert.deepEqual(v.opinionIds, ["X1-O2"]);
  assert.deepEqual(v.factors.method, { answer: "weak", note: "No method named.", cite: "Report p. 4" });
  assert.deepEqual(E.summary(c, "EC1"), { name: "Dr. Quinn Example", field: "biomechanics", weak: ["method"], looked: 2, of: E.FACTORS.length });
  assert.match(E.edit(c, "EC9", {}).error, /No challenge/);
  E.remove(c, "EC1");
  assert.equal(E.state(c).length, 0);
});

test("warnings: weak factors need cites, deadline, Georgia pretrial, Rule 702 burden", () => {
  const c = base();
  E.add(c, { expertId: "X1" });
  let w = E.warnings(c, "EC1", { law: "GA", today: "2099-01-01" });
  assert.ok(w.some(x => /at least one factor weak/.test(x)));
  assert.ok(w.some(x => /scheduling order/.test(x)));
  assert.ok(w.some(x => /24-7-702\(d\)/.test(x)));
  E.edit(c, "EC1", { relief: "limit", deadline: "2099-01-10", factors: { facts: { answer: "weak" } } });
  w = E.warnings(c, "EC1", { law: "US", today: "2099-02-01" });
  assert.ok(w.some(x => /record cite for "Enough facts or data"/.test(x)));
  assert.ok(w.some(x => /Pick which opinions/.test(x)));
  assert.ok(w.some(x => /has passed/.test(x)));
  assert.ok(w.some(x => /more likely than not/.test(x)));
  const d = DR.list(c, { now: "2099-01-01" }).find(x => x.id === "expert-challenge-EC1");
  assert.equal(d.due, "2099-01-10");
  assert.match(d.title, /Dr\. Quinn Example/);
});

test("motion and order: weak factors become headings with cites; limit names the opinions", () => {
  const c = base();
  E.add(c, { expertId: "X1" });
  E.edit(c, "EC1", { relief: "limit", opinionIds: ["X1-O1"], factors: { application: { answer: "weak", note: "Ignored <other> causes.", cite: "Dep. 45:3-12" }, peer: { answer: "ok" } } });
  const m = E.motionHtml(c, "EC1", { law: "GA", party: "Plaintiff", name: "Pat" });
  assert.match(m, /O\.C\.G\.A\. § 24-7-702/);
  assert.match(m, /1\. The method was not reliably applied/);
  assert.match(m, /Ignored &lt;other&gt; causes\. \(Dep\. 45:3-12\)/);
  assert.match(m, /<li>The fall caused the injury\.<\/li>/);
  assert.doesNotMatch(m, /peer review/);
  assert.match(m, /before the final pretrial conference/);
  assert.match(E.orderHtml(c, "EC1"), /may not offer these opinions at trial: The fall caused the injury\./);
  assert.match(E.rule("CA"), /Daubert or Frye/);
});
