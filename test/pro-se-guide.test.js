const test = require("node:test");
const assert = require("node:assert");
const G = require("../modules/pro-se-guide");

const NOW = new Date("2026-05-01T12:00:00Z");

test("annotate explains each legal term once, escapes the rest", () => {
  const html = G.annotate("Answer their interrogatories <now>; interrogatories again, and a request for admission.");
  assert.match(html, /<abbr class="legal-term"[^>]*title="Written questions[^"]*">interrogatories<\/abbr>/);
  assert.strictEqual((html.match(/>interrogatories</g) || []).length, 1);
  assert.match(html, /title="A written statement[^"]*">request for admission<\/abbr>/);
  assert.match(html, /&lt;now&gt;/);
});

test("a new case is told to fill in details, add evidence and write the chronology", () => {
  const steps = G.nextSteps({ caseInfo: {}, timeline: [], documents: [] }, { now: NOW });
  assert.deepStrictEqual(steps.map(s => s.id), ["details", "evidence", "chronology"]);
  assert.strictEqual(G.stage({ caseInfo: {} }, { now: NOW }).id, "starting");
});

test("their unanswered requests for admission come first, with the deemed-admitted warning and a draft button", () => {
  const c = {
    partyRole: "plaintiff",
    caseInfo: { caseNumber: "1", plaintiff: "A", defendant: "B", jurisdiction: "GA" },
    timeline: [{ text: "Admit the lease was signed.", servedBy: "defendant", servedOn: "2026-04-10", status: "" }],
    interrogatories: [{ text: "State your name.", servedBy: "defendant", servedOn: "2026-04-10" }],
    documents: [{ id: "Exhibit 1", pages: [{}] }]
  };
  const steps = G.nextSteps(c, { now: NOW });
  const rfa = steps.find(s => s.id === "respond-timeline");
  assert.ok(rfa, JSON.stringify(steps.map(s => s.id)));
  assert.ok(rfa.urgent);
  assert.match(rfa.detail, /deemed admitted/);
  assert.deepStrictEqual(rfa.action, { label: "Draft my responses", fn: "draftDiscoveryResponses", arg: "admissions" });
  assert.strictEqual(steps[0].id, "respond-timeline");
  assert.ok(steps.some(s => s.id === "respond-interrogatories"));
  assert.strictEqual(G.stage(c, { now: NOW }).id, "discovery");
  assert.strictEqual(G.stage({ ...c, interrogatories: [] }, { now: NOW }).id, "discovery");
});

test("checklists and help follow the court", () => {
  const ga = G.checklist("served", { caseInfo: { jurisdiction: "GA" } });
  assert.ok(ga.items.some(i => /30 days.*9-11-12/.test(i.text)));
  const us = G.checklist("served", { caseInfo: { jurisdiction: "US" } });
  assert.ok(us.items.some(i => /federal court.*21 days/.test(i.text)));
  const none = G.checklist("served", { caseInfo: {} });
  assert.ok(none.items.some(i => /Check the summons/.test(i.text)));
  assert.ok(G.resources({ caseInfo: { jurisdiction: "GA" } }).some(r => /9-15-2/.test(r.about)));
  assert.ok(!G.resources({ caseInfo: {} }).some(r => /Georgia/.test(r.title)));
  assert.ok(G.resources({}).some(r => /lawhelp/.test(r.url)));
  assert.strictEqual(G.checklist("nope"), null);
});
