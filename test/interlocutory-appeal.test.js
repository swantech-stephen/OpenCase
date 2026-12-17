const test = require("node:test");
const assert = require("node:assert");
const I = require("../modules/interlocutory-appeal");
const DR = require("../modules/deadline-rules");

test("state is read-only; picks up a ruling; answers and fit", () => {
  const c = { rulings: [{ id: "r1", title: "Order denying motion to dismiss", kind: "order", enteredOn: "2027-03-01" }] };
  assert.equal(I.state(c).route, "certified");
  assert.equal(c.interlocutory, undefined);
  I.set(c, { rulingId: "r1", answers: { controlling: "yes", difference: "yes", advance: "bad" } });
  assert.deepEqual([c.interlocutory.title, c.interlocutory.enteredOn], ["Order denying motion to dismiss", "2027-03-01"]);
  assert.equal(I.fit(c), "open");
  I.set(c, { answers: { advance: "yes" } });
  assert.equal(I.fit(c), "strong");
  I.set(c, { answers: { difference: "no" } });
  assert.equal(I.fit(c), "weak");
  I.set(c, { rulingId: "gone" });
  assert.equal(I.state(c).rulingId, "");
});

test("clocks and warnings, Georgia and federal", () => {
  const c = {};
  I.set(c, { enteredOn: "2027-03-01" });
  assert.deepEqual(I.dates(c, { law: "GA" }), { certificateBy: "2027-03-11" });
  assert.ok(I.warnings(c, { law: "GA", today: "2027-03-02" }).some(w => /by 2027-03-11\. Ask right away/.test(w)));
  assert.ok(I.warnings(c, { law: "GA", today: "2027-03-15" }).some(w => /this route is closed/.test(w)));
  assert.ok(I.warnings(c, { today: "2027-03-02" }).some(w => /no fixed deadline to ask/.test(w)));
  I.set(c, { certifiedOn: "2027-03-05" });
  assert.equal(I.dates(c).petitionBy, "2027-03-15");
  assert.ok(I.warnings(c, { today: "2027-03-06" }).some(w => /petition for permission to appeal with the court of appeals \(FRAP 5\) by 2027-03-15/.test(w)));
  I.set(c, { route: "injunction" });
  assert.deepEqual(I.dates(c), { noticeBy: "2027-03-31" });
  assert.ok(I.warnings(c).some(w => /1292\(a\)\(1\)/.test(w)));
});

test("drafts and deadlines", () => {
  const c = { caseInfo: { jurisdiction: "GA" } };
  I.set(c, { title: "Order on choice of law", enteredOn: "2027-03-01", question: "Does Georgia law govern the contract?", answers: { controlling: "yes", difference: "yes", advance: "yes" } });
  const m = I.certMotionHtml(c, { law: "GA", party: "Defendant" });
  assert.match(m, /Defendant asks the Court to certify the order "Order on choice of law" entered 2027-03-01 for immediate review under O\.C\.G\.A\. § 5-6-34\(b\)/);
  assert.match(m, /it presents a controlling question of law; there is substantial ground/);
  assert.match(I.certificateHtml(c, { law: "GA" }), /immediate review should be had/);
  assert.match(I.certificateHtml(c), /28 U\.S\.C\. § 1292\(b\)/);
  assert.match(I.petitionHtml(c), /FRAP|Federal Rule of Appellate Procedure 5/);
  assert.deepEqual(I.deadlineEntries(c, { law: "GA" }).map(d => [d.id, d.due]), [["interloc-cert", "2027-03-11"]]);
  I.set(c, { certifiedOn: "2027-03-08" });
  assert.deepEqual(I.deadlineEntries(c, { law: "GA" }).map(d => [d.id, d.due]), [["interloc-petition", "2027-03-18"]]);
  assert.ok(DR.list(c, { now: "2027-03-09" }).some(d => d.title === "Application for interlocutory appeal"));
  assert.deepEqual(I.deadlineEntries({}), []);
});
