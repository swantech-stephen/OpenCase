const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/playbooks");

test("every playbook has steps with a tool, a label and a place to review", () => {
  const ids = P.list().map(p => p.id);
  assert.deepEqual(ids, ["brief", "fill", "prefile"]);
  P.list().forEach(pb => {
    assert.ok(pb.label && pb.description);
    assert.equal(new Set(pb.steps.map(s => s.id)).size, pb.steps.length);
    pb.steps.forEach(s => { assert.ok(s.tool && s.label && s.review && (s.review.tab || s.review.fn), `${pb.id}/${s.id}`); });
  });
  // The playbooks that need no model have no AI steps
  ["brief", "prefile"].forEach(id => assert.ok(P.byId(id).steps.every(s => !s.ai)));
  assert.equal(P.byId("nope"), null);
});

test("the plan says which steps won't run and why", () => {
  const cd = { timeline: [{ event: "My account", kind: "testimony" }, { event: "A fact" }], documents: [{}], interrogatories: [{}] };
  assert.deepEqual(P.plan("fill", cd, { ai: true }).map(s => s.skip), ["", "", "", "", ""]);
  assert.ok(P.plan("fill", cd, { ai: false }).every(s => /Needs an AI model/.test(s.skip)));
  const empty = P.plan("fill", {}, { ai: true });
  assert.equal(empty[0].skip, "No testimony waiting to be split.");
  assert.equal(empty[1].skip, "No documents to search yet.");
  assert.deepEqual(P.plan("brief", {}, { ai: false }).map(s => !!s.skip), [false, false, false, true]);
  assert.deepEqual(P.plan("nope", cd), []);
});

test("testimony already split, or with facts waiting, isn't split again", () => {
  assert.equal(P.facts({ timeline: [{ event: "a", kind: "testimony", tid: "t1" }, { event: "b", fromTestimony: "t1" }] }).testimonyToSplit, 0);
  assert.equal(P.facts({ timeline: [{ event: "a", kind: "testimony", atoms: [{ status: "pending" }] }] }).testimonyToSplit, 0);
  assert.equal(P.facts({ timeline: [{ event: "a", kind: "testimony", atoms: [{ status: "dismissed" }] }, { event: "", kind: "testimony" }] }).testimonyToSplit, 1);
});

test("each step's line says what was found, and whether the person has something to look at", () => {
  const step = id => P.list().flatMap(p => p.steps).find(s => s.id === id);
  const deadlines = P.line(step("deadlines"), { result: [{ title: "Our response to their interrogatories", due: "2026-11-13", status: "32 days overdue" }, { title: "Trial", due: "2027-01-01", status: "in 17 days" }, { title: "Old", status: "done" }] });
  assert.equal(deadlines.text, "2 open deadlines, 1 overdue. Soonest: Our response to their interrogatories, 2026-11-13 (32 days overdue).");
  assert.equal(deadlines.attention, true);
  assert.deepEqual(P.line(step("deadlines"), { result: "No deadlines yet: no served dates are recorded." }), { text: "No open deadlines.", attention: false });
  assert.deepEqual(P.line(step("pii"), { result: { found: 0, pages: 0 } }), { text: "No personal information found by the patterns.", attention: false });
  assert.match(P.line(step("pii"), { result: { found: 3, pages: 2 } }).text, /3 items of personal information on 2 pages/);
  assert.match(P.line(step("privilege"), { result: { open: 1, exhibits: [{ exhibit: "Exhibit 4" }] } }).text, /1 exhibit may be privileged and is not yet decided: Exhibit 4/);
  assert.match(P.line(step("deficient"), { result: { rows: [{ request: "RFP 2", rating: "objection" }] } }).text, /1 response of theirs falls short: RFP 2 \(objection\)/);
  assert.match(P.line(step("next"), { result: { stage: "Discovery", steps: [{ step: "Answer their interrogatory" }] } }).text, /^Discovery\. Next: Answer their interrogatory\.$/);
  // A tool's own step text is used when there is no summary for it; errors and skips are said plainly
  assert.deepEqual(P.line(step("atomize"), { result: {}, stepText: "Split 1 testimony entry into 3 atomic facts, shown under it for review" }), { text: "Split 1 testimony entry into 3 atomic facts, shown under it for review", attention: true });
  assert.deepEqual(P.line(step("filings"), { result: { error: "The model stopped responding." } }), { text: "Couldn't finish: The model stopped responding.", attention: true, failed: true });
  assert.deepEqual(P.line(step("find-admissions"), { skipped: "Every one already has a response." }), { text: "Every one already has a response.", attention: false, skipped: true });
  assert.equal(P.line(step("find-admissions"), { result: { ok: true, searched: 4, found: 0 }, stepText: "Searched 4: 0 found" }).attention, false);
});

test("the brief reads as a short list", () => {
  assert.equal(P.brief("brief", [{ label: "Deadlines", text: "No open deadlines." }, { label: "What to do next", text: "Discovery: nothing pressing." }]),
    "Where things stand:\n- Deadlines: No open deadlines.\n- What to do next: Discovery: nothing pressing.");
});
