const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/rule-of-witnesses");

const base = () => ({ people: [
  { id: "a", name: "Ann Party", role: "Party" }, { id: "b", name: "Bob Witness", role: "Witness" },
  { id: "e", name: "Dr. Eve", role: "Expert" }, { id: "c", name: "Counsel", role: "Counsel" }, { id: "p", name: "Maybe", role: "Witness", proposed: true }
] });

test("witnesses from People: parties may stay, others are excluded; state is read-only", () => {
  const c = base();
  const s = R.state(c);
  assert.deepEqual(s.people.map(p => [p.id, p.status]), [["a", "party"], ["b", "excluded"], ["e", "excluded"]]);
  assert.equal(c.ruleOfWitnesses, undefined);
  assert.match(R.setPerson(c, "c", {}).error, /isn't on the witness list/);
  R.setPerson(c, "e", { status: "essential" });
  assert.match(R.warnings(c).join(" "), /Say why Dr\. Eve is essential/);
  R.setPerson(c, "e", { reason: "She must hear the testimony to give her opinion." });
  const g = R.groups(c);
  assert.deepEqual([g.excluded.map(p => p.id), g.exempt.map(p => p.id)], [["b"], ["a", "e"]]);
  assert.match(R.scriptText(c, { law: "GA" }), /O\.C\.G\.A\. § 24-6-615.*\nWe ask that Dr\. Eve be allowed to remain, because She must hear/);
});

test("invoking it, telling witnesses, violations and the written request", () => {
  const c = base();
  R.set(c, { invokedBy: "us", invokedOn: "2099-03-01" });
  assert.match(R.warnings(c).join(" "), /Tell Bob Witness, Dr\. Eve the rule is in effect/);
  R.setPerson(c, "b", { toldOn: "2099-03-01" });
  R.setPerson(c, "e", { status: "not-testifying" });
  assert.doesNotMatch(R.warnings(c).join(" "), /Tell /);
  assert.equal(R.addViolation(c, {}).error.startsWith("Say what happened"), true);
  const { violation } = R.addViolation(c, { who: "b", what: "Sat in during Ann's testimony", on: "2099-03-02" });
  assert.equal(violation.id, "V1");
  R.editViolation(c, "V1", { action: "objected" });
  assert.equal(R.state(c).violations[0].action, "objected");
  const html = R.motionHtml(c, { law: "US", party: "Plaintiff" });
  assert.match(html, /Fed\. R\. Evid\. 615/);
  assert.match(html, /include: Bob Witness\./);
  R.removeViolation(c, "V1");
  assert.equal(R.state(c).violations.length, 0);
});
