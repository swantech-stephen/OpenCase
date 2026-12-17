const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/supplement-discovery");
const People = require("../modules/people");

const mk = () => ({
  partyRole: "Plaintiff",
  interrogatories: [
    { servedBy: "Defendant", number: 1, text: "Identify every person with knowledge of the facts alleged.", response: "Jane Doe and Sam Roe." },
    { servedBy: "Defendant", number: 2, text: "State the amount of each item of damages.", response: "Investigation is continuing; Plaintiff will supplement." }
  ],
  documentRequests: [
    { servedBy: "Defendant", number: 1, text: "All photographs of the fence.", response: "Produced." },
    { servedBy: "Defendant", number: 2, text: "Your tax returns for 2020.", response: "Objection." }
  ],
  timeline: [],
  exhibits: [{ uid: "e1", name: "Fence photo 1.jpg" }],
  people: []
});

test("promises, additions since answering, undisclosed witnesses (#758)", () => {
  const c = mk();
  People.add(c, { name: "Jane Doe", role: "Witness" });
  assert.match(S.markAnswered(c, "interrogatories", "2026-05-01").answered.on, /2026/);
  assert.match(S.markAnswered(c, "nope", "2026-05-01").error, /Pick/);
  S.markAnswered(c, "documentRequests", "2026-05-01");
  People.add(c, { name: "Pat Lee", role: "Witness" });
  c.exhibits.push({ uid: "e2", name: "Fence photo 2.jpg" }, { uid: "e3", name: "Lunch receipt" });

  const p = S.promised(c);
  assert.deepEqual(p.map(x => `${x.kind}:${x.number}`), ["interrogatories:2"]);

  const n = S.newSince(c);
  const rog1 = n.find(x => x.kind === "interrogatories" && x.number === 1);
  assert.deepEqual(rog1.added.map(a => a.label), ["Pat Lee (Witness)"]);
  const rfp1 = n.find(x => x.kind === "documentRequests" && x.number === 1);
  assert.deepEqual(rfp1.added.map(a => a.id), ["e2"]);
  assert.ok(!n.some(x => x.kind === "documentRequests" && x.number === 2));

  assert.deepEqual(S.undisclosed(c).map(u => u.name), ["Pat Lee"]);
  const r = S.review(c);
  assert.ok(r.warnings.some(w => /Pat Lee/.test(w) && /37\(c\)\(1\)/.test(w)));
  assert.ok(r.warnings.some(w => /legal advice/.test(w)));
  assert.ok(S.review(c, { law: "GA" }).warnings.some(w => /9-11-26\(e\)/.test(w)));
});

test("draft updates, the response and recording it as served", () => {
  const c = mk();
  S.markAnswered(c, "interrogatories", "2026-05-01");
  assert.match(S.setDraft(c, "interrogatories", 9, "x").error, /No\. 9/);
  S.setDraft(c, "interrogatories", 2, "Repair: $1,200.\nFence: $3,400.");
  S.setDraft(c, "interrogatories", 1, "Also Pat Lee, neighbor.");
  assert.deepEqual(S.pending(c).map(i => i.number), [1, 2]);
  const html = S.responseHtml(c, { party: "Plaintiff", law: "GA" });
  assert.match(html, /INTERROGATORY NO\. 2:/);
  assert.match(html, /SUPPLEMENTAL RESPONSE:<\/strong> Repair: \$1,200\.<br>Fence/);
  assert.match(html, /9-11-26\(e\)/);
  assert.doesNotMatch(html, /REQUEST FOR PRODUCTION/);
  assert.match(S.recordServed(c, "bad").error, /date/);
  const { served } = S.recordServed(c, "2026-06-01");
  assert.equal(served.id, "S1");
  assert.equal(S.pending(c).length, 0);
  assert.equal(S.state(c).answered.interrogatories.on, "2026-06-01");
  assert.equal(S.promised(c).length, 0, "the promise was kept by the supplement");
  assert.equal(S.undisclosed(c).length, 0);
  People.add(c, { name: "Pat Lee", role: "Witness" });
  assert.equal(S.undisclosed(c).length, 0, "named in the served supplement");
});
