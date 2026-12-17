const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/trial-errors");
const M = require("../modules/matter-of-law");
const I = require("../modules/instruction-objections");
const J = require("../modules/jury-notes");
const R = require("../modules/reconsideration");

const base = () => {
  const c = { partyRole: "defendant", counts: [{ id: "c1", title: "Negligence" }], trialNotes: [
    { id: "n1", kind: "objection", by: "us", ruling: "overruled", objection: "Hearsay", text: "Manager repeated a customer", day: "2099-03-01", at: "2099-03-01T10:00" },
    { id: "n2", kind: "objection", by: "them", ruling: "sustained", objection: "Relevance", text: "Our safety log", day: "2099-03-01", at: "2099-03-01T11:00" },
    { id: "n3", kind: "objection", by: "us", ruling: "pending", objection: "Leading", text: "Direct of the plaintiff", day: "2099-03-02", at: "2099-03-02T09:00" }
  ] };
  M.addGround(c, { text: "No evidence of damages", raisedOn: "2099-03-02" });
  M.addGround(c, { text: "No evidence of notice" });
  I.setRequest(c, 1, { status: "refused", grounds: "Duty must be charged.", raisedOn: "2099-03-02" });
  I.addObjection(c, { charge: "sudden emergency", grounds: "No evidence of an emergency.", raisedOn: "2099-03-02", ruling: "sustained" });
  J.add(c, { text: "Can we see the lease?", day: "2099-03-03", time: "10:00", objection: "the lease wasn't admitted" });
  return c;
};

test("collects errors from every trial tool with whether each looks preserved", () => {
  const c = base();
  const rows = T.list(c);
  const by = Object.fromEntries(rows.map(r => [r.ref, r.preservation]));
  assert.equal(by["evidence:note:n1"], "preserved");
  assert.equal(by["evidence:note:n2"], "weak");
  assert.equal(by["evidence:note:n3"], "not-preserved");
  assert.equal(by["jmol:G1"], "preserved");
  assert.equal(by["jmol:G2"], "weak");
  assert.equal(by["charge:request:1"], "preserved");
  assert.equal(by["charge:objection:IO1"], undefined, "the court changed the charge, so it isn't an error");
  assert.equal(by["jury-note:JN1"], "weak");
  const days = rows.map(r => r.day || "~");
  assert.deepEqual(days, [...days].sort(), "dated oldest first, undated last");
  assert.equal(c.trialErrors, undefined);
  assert.deepEqual(T.counts(c), { total: 7, picked: 0, preserved: 3, weak: 3, "not-preserved": 1 });
});

test("picked errors go to a motion for new trial once, and to the appeal list", () => {
  const c = base();
  assert.match(T.sendToNewTrial(c).error, /Pick the errors/);
  T.set(c, "evidence:note:n1", { picked: true, why: "it was the only evidence of notice", cite: "Tr. 2:45" });
  T.set(c, "jmol:G1", { picked: true });
  const first = T.sendToNewTrial(c, { judgmentOn: "2099-03-10" });
  assert.deepEqual(first, { motionId: "RC1", added: 2 });
  const m = R.get(c, "RC1");
  assert.equal(m.kind, "new-trial");
  assert.deepEqual(m.grounds.map(g => [g.kind, g.text, g.cites]), [
    ["trial-error", "Our Hearsay objection was overruled: Manager repeated a customer. It was the only evidence of notice.", ["Tr. 2:45"]],
    ["weight-of-evidence", "No evidence of damages.", []]
  ]);
  assert.deepEqual(T.sendToNewTrial(c), { motionId: "RC1", added: 0 });
  assert.match(T.appealText(c), /1\. Our Hearsay objection.*\[Tr\. 2:45\]\. Looks preserved\. Why it mattered: it was the only evidence of notice\./);
});
