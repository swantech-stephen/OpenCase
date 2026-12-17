const test = require("node:test");
const assert = require("node:assert");
const A = require("../modules/appoint-counsel");

test("state is read-only; reasons, contacts and outcome are cleaned", () => {
  const c = {};
  assert.deepEqual(A.state(c).reasons, []);
  assert.equal(c.counselRequest, undefined);
  A.set(c, { reasons: ["complex", "bogus", "complex"], outcome: "nope" });
  assert.deepEqual(c.counselRequest.reasons, ["complex"]);
  assert.equal(c.counselRequest.outcome, "");
  A.toggleReason(c, "incarcerated", true);
  A.toggleReason(c, "complex", false);
  assert.deepEqual(A.state(c).reasons, ["incarcerated"]);
  assert.ok(A.addContact(c, {}).error);
  A.addContact(c, { who: "Legal Aid", kind: "legalAid", on: "2026-11-01", answer: "declined" });
  A.updateContact(c, 0, { answer: "conflict" });
  assert.equal(A.state(c).contacts[0].answer, "conflict");
});

test("warnings track efforts, fee waiver and Georgia", () => {
  const c = {};
  const w = A.warnings(c);
  assert.ok(w.some(x => /at least three/.test(x)));
  assert.ok(w.some(x => /1915\(e\)\(1\)/.test(x)));
  c.feeWaiver = { outcome: "granted" };
  for (const who of ["A", "B", "C"]) A.addContact(c, { who, answer: "declined" });
  A.set(c, { reasons: ["complex"], details: "Could not get records." });
  const w2 = A.warnings(c);
  assert.ok(!w2.some(x => /at least three|1915/.test(x)));
  assert.ok(A.warnings(c, { law: "GA" }).some(x => /no general statute/.test(x)));
  assert.match(A.places("GA").join(" "), /Georgia Legal Services/);
});

test("motion uses third person and lists contacts", () => {
  const c = { feeWaiver: { outcome: "granted" } };
  A.set(c, { reasons: ["incarcerated", "complex"] });
  A.addContact(c, { who: "Atlanta Legal Aid", kind: "legalAid", on: "2026-10-02", answer: "ineligible" });
  const html = A.motionHtml(c, { party: "Plaintiff" });
  assert.match(html, /Plaintiff is incarcerated or confined, which limits Plaintiff's ability/);
  assert.match(html, /Atlanta Legal Aid \(legal aid office\), 2026-10-02: not eligible/);
  assert.match(html, /1915\(e\)\(1\), and states that Plaintiff has been allowed/);
  assert.doesNotMatch(A.motionHtml(c, { law: "GA" }), /1915/);
});
