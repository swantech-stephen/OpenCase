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

test("next steps include new docket entries, follow-ups due and unproven claim elements, and limit 0 gives them all", () => {
  const NOW2 = new Date("2026-06-10T12:00:00Z");
  const c = {
    caseInfo: { caseNumber: "26-CV-1", plaintiff: "Ann", defendant: "Bob" },
    timeline: [{ uid: "t1", date: "2026-01-02", event: "The roof leaked." }],
    documents: [],
    counts: [{ id: "c1", title: "Breach of contract" }],
    board: { cards: [], links: [], elements: [{ id: "e1", countKey: "c1", text: "A contract existed" }] },
    docketWatch: { url: "x", entries: [{ id: "d1", number: 12, text: "Motion to dismiss", reviewed: false, deadline: { date: "2026-06-24" } }] },
    correspondence: [{ id: "k1", type: "letter", method: "Email", with: "Opposing counsel", topic: "Late answers", date: "2026-05-20", followUp: "2026-06-01", requests: [] }]
  };
  const steps = G.nextSteps(c, { now: NOW2, limit: 0 });
  const ids = steps.map(s => s.id);
  assert.ok(ids.includes("docket"), ids.join());
  assert.ok(ids.includes("follow-up-k1"), ids.join());
  assert.ok(ids.includes("proof-gaps"), ids.join());
  const docket = steps.find(s => s.id === "docket");
  assert.equal(docket.urgent, true);
  assert.match(docket.title, /Review 1 new docket entry: a response is due/);
  assert.equal(docket.action.fn, "openDocketWatch");
  assert.match(steps.find(s => s.id === "proof-gaps").detail, /A contract existed/);
  assert.equal(ids.indexOf("docket"), 0, "the urgent docket deadline comes first");
  assert.ok(G.nextSteps(c, { now: NOW2 }).length <= 6);
});

test("working out the next steps never changes the case (a loaded cloud copy must stay in sync)", () => {
  const G = require("../modules/pro-se-guide");
  const c = { caseInfo: {}, timeline: [{ date: "2026-03-01", event: "x", status: "Undisputed", servedBy: "PLAINTIFF" }] };
  const before = JSON.stringify(c);
  G.nextSteps(c, { limit: 0 });
  G.stage(c);
  assert.strictEqual(JSON.stringify(c), before);
});

test("a trial set for today still counts as soon on a US evening (the day is this computer's, not UTC's)", () => {
  const { execFileSync } = require("node:child_process");
  const script = `const C = require("./modules/calendar-export"); C.events = () => [{ date: "2026-01-09", title: "Bench trial" }];
    const G = require("./modules/pro-se-guide"); const s = G.stage({}, { now: new Date(2026, 0, 9, 21, 30) }); process.stdout.write(String(s.id || s));`;
  const out = execFileSync(process.execPath, ["-e", script], { cwd: require("node:path").join(__dirname, ".."), env: { ...process.env, TZ: "America/New_York" } }).toString();
  assert.equal(out, "trial");
});

test("the plaintiff's unanswered counts are the other side's counterclaim, not the complaint", () => {
  const G = require("../modules/pro-se-guide");
  const D = require("../modules/demo-cases");
  const titles = role => { const c = JSON.parse(JSON.stringify(D.DEMO_CASES.pigs.data)); c.partyRole = role; return G.nextSteps(c, { now: new Date("2026-10-20T12:00:00Z") }).map(s => s.title); };
  const asPlaintiff = titles("PLAINTIFF"), asDefendant = titles("DEFENDANT");
  assert.ok(!asPlaintiff.includes("Answer the complaint"), asPlaintiff.join(" | "));
  if (asPlaintiff.some(t => /^Answer the c/.test(t))) assert.ok(asPlaintiff.includes("Answer the counterclaim"));
  assert.ok(!asDefendant.includes("Answer the counterclaim"), asDefendant.join(" | "));
});
