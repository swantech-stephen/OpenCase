const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/offers-of-proof");
const L = require("../modules/live-trial");

const base = () => {
  const c = { people: [{ id: "p1", name: "Sam Witness", role: "Witness" }], exhibits: [], trialNotes: [] };
  const t = n => new Date(`2099-03-01T1${n}:00:00Z`);
  L.logObjection(c, { objection: "hearsay", by: "them", ruling: "sustained", witness: "p1", now: t(0) });
  L.logObjection(c, { objection: "leading", by: "us", ruling: "overruled", now: t(1) });
  L.logObjection(c, { objection: "relevance", by: "us", ruling: "pending", now: t(2) });
  L.logObjection(c, { objection: "speculation", by: "us", ruling: "sustained", now: t(3) });
  L.logObjection(c, { objection: "foundation", by: "them", ruling: "overruled", now: t(4) });
  return c;
};

test("review sorts each ruling by what it needs", () => {
  const c = base();
  assert.deepEqual(P.review(c).map(r => r.status), ["needs-proffer", "preserved", "needs-ruling", "curative", "ok"]);
  assert.equal(c.offersOfProof, undefined);
  assert.deepEqual(P.counts(c), { "needs-proffer": 1, preserved: 1, "needs-ruling": 1, curative: 1, ok: 1 });
});

test("an offer from a sustained objection; script, warnings, proffer", () => {
  const c = base();
  const src = P.review(c)[0].source;
  const o = P.startFrom(c, src).offer;
  assert.deepEqual([o.id, o.witness, o.kind, o.day], ["OP1", "p1", "testimony", "2099-03-01"]);
  assert.equal(P.startFrom(c, src).existing, true);
  assert.match(P.startFrom(c, "note:nope").error, /isn't in the trial log/);
  let w = P.warnings(c, "OP1");
  assert.ok(w.some(x => /question that was blocked/.test(x)) && w.some(x => /would have answered/.test(x)));
  P.edit(c, "OP1", { question: "What did the manager say?", answer: "that he knew the floor was wet", relevance: "notice", admissible: "a party's own statement <801>", source: "hack" });
  assert.equal(P.find(c, "OP1").source, src);
  assert.equal(P.review(c)[0].status, "proffered");
  assert.equal(P.review(c)[0].offerId, "OP1");
  assert.match(P.scriptText(c, "OP1"), /If Sam Witness were allowed to answer the question, "What did the manager say\?", Sam Witness would testify that he knew the floor was wet\./);
  const h = P.proffHtml(c, "OP1", { law: "GA", party: "Plaintiff" });
  assert.match(h, /O\.C\.G\.A\. § 24-1-103/);
  assert.match(h, /&lt;801&gt;/);
  w = P.warnings(c, "OP1");
  assert.ok(w.some(x => /note the date/.test(x)));
  P.remove(c, "OP1");
  assert.equal(P.review(c)[0].status, "needs-proffer");
});

test("an exhibit offer builds the exhibit script; edit errors", () => {
  const c = base();
  const o = P.add(c, { kind: "exhibit", exhibit: "P-7", answer: "the repair log" }).offer;
  assert.match(P.scriptText(c, o.id), /Exhibit P-7 be marked and kept with the record\. It shows the repair log\./);
  assert.match(P.proffHtml(c, o.id), /Fed\. R\. Evid\. 103/);
  assert.match(P.edit(c, "OP9", {}).error, /No offer/);
});
