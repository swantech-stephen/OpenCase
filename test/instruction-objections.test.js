const test = require("node:test");
const assert = require("node:assert");
const I = require("../modules/instruction-objections");
const B = require("../modules/case-board");

const base = () => {
  const c = { partyRole: "plaintiff", counts: [{ id: "c1", title: "Negligence" }, { id: "c2", title: "Fraud" }] };
  B.addElement(c, "c1", "the defendant owed a duty of care");
  B.addElement(c, "c1", "the plaintiff suffered damages");
  return c;
};

test("requests come from the claims; state is read-only; the court's wording is checked against our elements", () => {
  const c = base();
  const s = I.state(c);
  assert.deepEqual(s.requests.map(q => [q.no, q.title, q.status]), [[1, "Negligence", "pending"], [2, "Fraud", "pending"]]);
  assert.equal(c.instructionObjections, undefined);
  assert.deepEqual(I.missingElements(["the plaintiff suffered damages", "the defendant owed a duty of care"], "The defendant owed the plaintiff a duty of care."), ["the plaintiff suffered damages"]);
  assert.deepEqual(I.missingElements(["anything"], ""), []);
  assert.match(I.wrongBurden("must prove by clear and convincing evidence"), /clear and convincing/);
  assert.equal(I.wrongBurden("by a preponderance of the evidence"), "");
  I.setRequest(c, 1, { status: "modified", courtText: "Plaintiff must prove beyond a reasonable doubt that the defendant owed a duty of care." });
  const r = I.review(c).find(x => x.ref === "request:1");
  assert.equal(r.status, "needs-objection");
  assert.equal(r.flags.length, 2);
  assert.equal(I.review(c).find(x => x.ref === "request:2").status, "needs-ruling");
  assert.equal(I.setRequest(c, 9, {}).error, "No request to charge No. 9.");
});

test("timing: federal objections after the charge are late; Georgia allows them before the verdict", () => {
  const c = base();
  I.set(c, { chargedOn: "2099-03-02" });
  I.setRequest(c, 1, { status: "refused", grounds: "The duty element is the heart of the claim.", raisedOn: "2099-03-03" });
  assert.equal(I.review(c, { law: "US" })[0].status, "late");
  assert.equal(I.review(c, { law: "GA" })[0].status, "preserved");
  I.setRequest(c, 1, { raisedOn: "2099-03-01" });
  assert.equal(I.review(c, { law: "US" })[0].status, "preserved");
  assert.match(I.warnings(c, { law: "GA" }).join(" "), /5-5-24\(a\)/);
  assert.match(I.warnings(c, { law: "US" }).join(" "), /51\(d\)\(1\)\(B\)/);
});

test("objections to the court's charges, script and the written filing", () => {
  const c = base();
  assert.equal(I.addObjection(c, {}).error, "Say which charge you object to.");
  const { objection } = I.addObjection(c, { charge: "comparative fault", problem: "evidence" });
  assert.equal(objection.id, "IO1");
  assert.equal(I.review(c).find(x => x.ref === "objection:IO1").status, "needs-objection");
  I.editObjection(c, "IO1", { grounds: "No witness testified the plaintiff was careless.", raisedOn: "2099-03-01", ruling: "overruled" });
  assert.equal(I.review(c).find(x => x.ref === "objection:IO1").status, "preserved");
  I.setRequest(c, 2, { status: "refused", grounds: "Fraud must be charged with its elements." });
  const script = I.scriptText(c, { law: "US" });
  assert.match(script, /refusal of our Request to Charge No\. 2 \(Fraud\)\. Fraud must be charged with its elements\./);
  assert.match(script, /charge on comparative fault: no evidence supports it\. No witness testified the plaintiff was careless\./);
  const html = I.objectionsHtml(c, { law: "GA", party: "Plaintiff" });
  assert.match(html, /O\.C\.G\.A\. § 5-5-24\(a\)/);
  assert.match(html, /Request to Charge No\. 2 \(Fraud\) was refused/);
  assert.match(html, /Stated on the record on 2099-03-01/);
  I.removeObjection(c, "IO1");
  assert.equal(I.state(c).objections.length, 0);
});
