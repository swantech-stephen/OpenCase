const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/sj-discovery");
const DR = require("../modules/deadline-rules");

const base = () => ({
  partyRole: "plaintiff",
  interrogatories: [{ id: "i1", text: "Identify who inspected the stairs.", servedBy: "plaintiff", status: "Pending", servedOn: "2026-10-01" },
    { id: "i2", text: "Their questions to us", servedBy: "defendant", status: "Pending" }],
  documentRequests: [{ id: "r1", text: "Inspection logs.", servedBy: "plaintiff", status: "Produced", response: "See attached." }]
});

test("our requests only, with what still waits; facts keep known refs", () => {
  const c = base();
  const reqs = S.ourRequests(c);
  assert.deepEqual(reqs.map(r => [r.ref, r.label, r.waiting]), [["interrogatories:i1", "Interrogatory 1", true], ["documentRequests:r1", "Request for production 1", false]]);
  assert.equal(S.state(c).facts.length, 0);
  assert.equal(c.sjDiscovery, undefined);
  assert.match(S.addFact(c, {}).error, /what fact/);
  const f = S.addFact(c, { fact: "Who inspected the stairs", refs: ["interrogatories:i1", "interrogatories:i2", "x:y"] }).fact;
  assert.deepEqual([f.id, f.refs], ["F1", ["interrogatories:i1"]]);
  S.setFact(c, "F1", { why: "Not answered yet." });
  assert.equal(S.state(c).facts[0].why, "Not answered yet.");
  S.removeFact(c, "F1");
  assert.equal(S.state(c).facts.length, 0);
});

test("warnings: specifics, diligence, answered requests, cutoff, due date", () => {
  const c = base();
  let w = S.warnings(c, { today: "2026-11-01" });
  assert.ok(w.some(x => /when their motion was served/.test(x)));
  assert.ok(w.some(x => /general statement.*Fed\. R\. Civ\. P\. 56\(d\)/.test(x)));
  S.set(c, { motionServedOn: "2026-10-20", cutoff: "2026-10-15" });
  S.addFact(c, { fact: "The inspection logs", refs: ["documentRequests:r1"] });
  S.addFact(c, { fact: "What the manager saw", plan: "Deposition of the manager" });
  w = S.warnings(c, { today: "2026-11-01" });
  assert.ok(w.some(x => /local rule/.test(x)));
  assert.ok(w.some(x => /"The inspection logs": say why/.test(x)));
  assert.ok(w.some(x => /Request for production 1 has been answered/.test(x)));
  assert.ok(w.some(x => /cutoff \(2026-10-15\) has passed/.test(x)));
  assert.ok(w.some(x => /28 U\.S\.C\. § 1746/.test(x)));
  assert.equal(S.responseDue(c, { law: "GA" }), "2026-11-19");
  assert.ok(S.warnings(c, { law: "GA", today: "2026-11-25" }).some(x => /was due 2026-11-19/.test(x)));
});

test("declaration and response; deadline", () => {
  const c = { ...base(), caseInfo: { jurisdiction: "GA" } };
  S.set(c, { motionServedOn: "2026-10-20" });
  S.addFact(c, { fact: "Who inspected the stairs", matters: "Their motion says no one knew of the defect.", refs: ["interrogatories:i1"], why: "They haven't answered." });
  const d = S.declarationHtml(c, { law: "GA", name: "Ann Poe" });
  assert.match(d, /I, Ann Poe, being duly sworn/);
  assert.match(d, /served on 2026-10-20/);
  assert.match(d, /How it will be obtained: Interrogatory 1 \(served 2026-10-01, not yet answered\)/);
  assert.match(d, /Notary Public/);
  assert.match(S.declarationHtml(c), /penalty of perjury/);
  assert.match(S.responseHtml(c, { law: "GA" }), /O\.C\.G\.A\. § 9-11-56\(f\).*\(1\) Who inspected the stairs/);
  assert.deepEqual(S.deadlineEntries(c, { law: "GA" }).map(x => [x.id, x.due]), [["sj-response", "2026-11-19"]]);
  assert.ok(DR.list(c, { now: "2026-11-01" }).some(x => x.title === "Respond to their motion for summary judgment"));
  assert.deepEqual(S.deadlineEntries({}), []);
});
