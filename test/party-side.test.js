// Run with: npm test
// Which side served or asserted each item, derived "ours" and "theirs", the migration of saved cases,
// and the places that must keep the other side's items out of our documents.
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../modules/party-side");
const { DEMO_CASES } = require("../modules/demo-cases");
const AI = require("../modules/answer-ingest");
const D = require("../modules/discovery-ai");

// --- ours and theirs come from the role, the stored value is the actual party ------------------------

test("our side is the defendant only for a DEFENDANT role", () => {
  assert.equal(P.ourSide("DEFENDANT"), "DEFENDANT");
  assert.equal(P.ourSide("defendant"), "DEFENDANT");
  assert.equal(P.ourSide("PLAINTIFF"), "PLAINTIFF");
  assert.equal(P.ourSide(undefined), "PLAINTIFF");
  assert.equal(P.ourSide("nonsense"), "PLAINTIFF");
  assert.equal(P.theirSide("PLAINTIFF"), "DEFENDANT");
  assert.equal(P.theirSide("DEFENDANT"), "PLAINTIFF");
  assert.equal(P.oppositeSide("PLAINTIFF"), "DEFENDANT");
});

test("the same item is ours or theirs depending on the role, so a role switch changes the meaning, not the data", () => {
  const item = { servedBy: "PLAINTIFF" };
  assert.equal(P.isOurs(item, "PLAINTIFF"), true);
  assert.equal(P.isTheirs(item, "PLAINTIFF"), false);
  assert.equal(P.isOurs(item, "DEFENDANT"), false);
  assert.equal(P.isTheirs(item, "DEFENDANT"), true);
  assert.equal(item.servedBy, "PLAINTIFF");
});

test("an item with no side counts as ours, so older data still shows up in our documents", () => {
  assert.equal(P.sideOf({}, "DEFENDANT"), "DEFENDANT");
  assert.equal(P.sideOf({ servedBy: "bogus" }, "PLAINTIFF"), "PLAINTIFF");
  assert.equal(P.isOurs(null, "PLAINTIFF"), true);
  assert.equal(P.sideOf({ servedBy: " defendant " }, "PLAINTIFF"), "DEFENDANT");
});

test("labels name the party and say whose it is in plain words", () => {
  assert.equal(P.possessive("PLAINTIFF"), "Plaintiff's");
  assert.equal(P.possessive("DEFENDANT"), "Defendant's");
  assert.equal(P.label("PLAINTIFF", "PLAINTIFF"), "Plaintiff's (ours)");
  assert.equal(P.label("DEFENDANT", "PLAINTIFF"), "Defendant's (the other side's)");
  assert.equal(P.label("PLAINTIFF", "DEFENDANT"), "Plaintiff's (the other side's)");
  assert.equal(P.label("DEFENDANT", "DEFENDANT"), "Defendant's (ours)");
});

test("filterBySide returns ours, theirs or everything, and counts each", () => {
  const items = [{ servedBy: "PLAINTIFF", n: 1 }, { servedBy: "DEFENDANT", n: 2 }, { n: 3 }, { servedBy: "DEFENDANT", n: 4 }];
  assert.deepEqual(P.filterBySide(items, "ours", "PLAINTIFF").map(i => i.n), [1, 3]);
  assert.deepEqual(P.filterBySide(items, "theirs", "PLAINTIFF").map(i => i.n), [2, 4]);
  assert.deepEqual(P.filterBySide(items, "ours", "DEFENDANT").map(i => i.n), [2, 3, 4]);
  assert.deepEqual(P.filterBySide(items, "all", "PLAINTIFF").map(i => i.n), [1, 2, 3, 4]);
  assert.deepEqual(P.sideCounts(items, "PLAINTIFF"), { all: 4, ours: 2, theirs: 2 });
  assert.deepEqual(P.filterBySide(undefined, "ours", "PLAINTIFF"), []);
});

test("new items start where they should: ours for discovery and events, plaintiff for counts, theirs from uploads", () => {
  assert.equal(P.defaultSide("interrogatories", "DEFENDANT", "manual"), "DEFENDANT");
  assert.equal(P.defaultSide("documentRequests", "PLAINTIFF", "manual"), "PLAINTIFF");
  assert.equal(P.defaultSide("timeline", "DEFENDANT", "manual"), "DEFENDANT");
  assert.equal(P.defaultSide("counts", "DEFENDANT", "manual"), "PLAINTIFF");
  assert.equal(P.defaultSide("counts", "PLAINTIFF", "manual"), "PLAINTIFF");
  assert.equal(P.defaultSide("interrogatories", "PLAINTIFF", "upload"), "DEFENDANT");
  assert.equal(P.defaultSide("documentRequests", "DEFENDANT", "upload"), "PLAINTIFF");
  assert.equal(P.defaultSide("timeline", "PLAINTIFF", "answer"), "DEFENDANT");
});

// --- response status ---------------------------------------------------------------------------------

test("discovery statuses differ by kind and a missing status comes from the response text", () => {
  assert.deepEqual(P.discoveryStatusOptions("interrogatories").map(o => o.value), ["Pending", "Answered", "Objection"]);
  assert.deepEqual(P.discoveryStatusOptions("documentRequests").map(o => o.value), ["Pending", "Produced", "Objection"]);
  assert.equal(P.discoveryStatusLabel("interrogatories", "Pending"), "Not yet answered");
  assert.equal(P.discoveryStatusLabel("documentRequests", "Pending"), "Not yet produced");
  assert.equal(P.normalizeDiscoveryStatus("interrogatories", undefined, ""), "Pending");
  assert.equal(P.normalizeDiscoveryStatus("interrogatories", undefined, "Yes."), "Answered");
  assert.equal(P.normalizeDiscoveryStatus("documentRequests", "", "Attached."), "Produced");
  assert.equal(P.normalizeDiscoveryStatus("documentRequests", "Objection", ""), "Objection");
  assert.equal(P.normalizeDiscoveryStatus("interrogatories", "Produced", ""), "Pending", "a status from the other kind is not valid");
});

test("what is still waiting on a response, for each kind", () => {
  assert.equal(P.awaitingResponse("counts", { answer: "" }), true);
  assert.equal(P.awaitingResponse("counts", { answer: "Denied." }), false);
  assert.equal(P.awaitingResponse("timeline", { status: "Pending" }), true);
  assert.equal(P.awaitingResponse("timeline", {}), true);
  assert.equal(P.awaitingResponse("timeline", { status: "Denied" }), false);
  assert.equal(P.awaitingResponse("interrogatories", { text: "Q", response: "" }), true);
  assert.equal(P.awaitingResponse("interrogatories", { status: "Answered", response: "A" }), false);
  assert.equal(P.awaitingResponse("documentRequests", { status: "Objection", response: "" }), false);
});

test("the other side's unanswered items are what we owe; ours unanswered are what we wait on", () => {
  const items = [
    { servedBy: "PLAINTIFF", status: "Pending", response: "" },
    { servedBy: "PLAINTIFF", status: "Answered", response: "A" },
    { servedBy: "DEFENDANT", status: "Pending", response: "" },
    { servedBy: "DEFENDANT", status: "Objection", response: "" },
    { servedBy: "DEFENDANT", status: "Pending", response: "" }
  ];
  assert.equal(P.awaitingOurResponse("interrogatories", items, "PLAINTIFF").length, 2);
  assert.equal(P.awaitingTheirResponse("interrogatories", items, "PLAINTIFF").length, 1);
  assert.equal(P.awaitingOurResponse("interrogatories", items, "DEFENDANT").length, 1);
  assert.equal(P.awaitingTheirResponse("interrogatories", items, "DEFENDANT").length, 2);
});

// --- migrating a saved case --------------------------------------------------------------------------

function oldCase(partyRole) {
  return {
    partyRole,
    counts: [
      { id: "c1", title: "Breach of contract", description: "d", answer: "" },
      { id: "c2", title: "Counterclaim: Nuisance", description: "d", answer: "" }
    ],
    timeline: [
      { date: "Jan 1, 2026", event: "Something happened", status: "Admitted", response: "Admitted." },
      "A bare string event"
    ],
    interrogatories: [
      { id: "i1", text: "Q1", response: "" },
      { id: "i2", text: "Q2", response: "An answer" }
    ],
    documentRequests: [
      { id: "r1", text: "R1", response: "Here they are" }
    ]
  };
}

test("migration: a plaintiff's old case gets plaintiff counts and our side on everything else", () => {
  const data = P.migrateCaseData(oldCase("PLAINTIFF"));
  assert.deepEqual(data.counts.map(c => c.servedBy), ["PLAINTIFF", "DEFENDANT"]);
  assert.deepEqual(data.timeline.map(t => t.servedBy), ["PLAINTIFF", "PLAINTIFF"]);
  assert.deepEqual(data.interrogatories.map(i => i.servedBy), ["PLAINTIFF", "PLAINTIFF"]);
  assert.deepEqual(data.documentRequests.map(i => i.servedBy), ["PLAINTIFF"]);
});

test("migration: a defendant's old case keeps counts with the plaintiff and puts our discovery on the defendant", () => {
  const data = P.migrateCaseData(oldCase("DEFENDANT"));
  assert.deepEqual(data.counts.map(c => c.servedBy), ["PLAINTIFF", "DEFENDANT"], "the complaint's counts are the plaintiff's");
  assert.deepEqual(data.timeline.map(t => t.servedBy), ["DEFENDANT", "DEFENDANT"]);
  assert.deepEqual(data.interrogatories.map(i => i.servedBy), ["DEFENDANT", "DEFENDANT"]);
  assert.deepEqual(data.documentRequests.map(i => i.servedBy), ["DEFENDANT"]);
});

test("migration: discovery items get a response status from their response text", () => {
  const data = P.migrateCaseData(oldCase("PLAINTIFF"));
  assert.deepEqual(data.interrogatories.map(i => i.status), ["Pending", "Answered"]);
  assert.deepEqual(data.documentRequests.map(i => i.status), ["Produced"]);
});

test("migration: a bare-string timeline entry becomes an event object and nothing else changes", () => {
  const data = P.migrateCaseData(oldCase("PLAINTIFF"));
  assert.deepEqual(data.timeline[1], { date: "", event: "A bare string event", status: "Pending", response: "", servedBy: "PLAINTIFF" });
  assert.equal(data.timeline[0].status, "Admitted");
  assert.equal(data.timeline[0].response, "Admitted.");
  assert.equal(data.counts[0].title, "Breach of contract");
});

test("migration keeps a side and status already set, and running it again changes nothing", () => {
  const data = oldCase("PLAINTIFF");
  data.interrogatories[0].servedBy = "DEFENDANT";
  data.interrogatories[0].status = "Objection";
  data.counts[0].servedBy = "DEFENDANT";
  P.migrateCaseData(data);
  assert.equal(data.interrogatories[0].servedBy, "DEFENDANT");
  assert.equal(data.interrogatories[0].status, "Objection");
  assert.equal(data.counts[0].servedBy, "DEFENDANT");
  const once = JSON.stringify(data);
  P.migrateCaseData(data);
  assert.equal(JSON.stringify(data), once);
});

test("migration repairs an invalid side and copes with a case that has no lists", () => {
  const data = P.migrateCaseData({ partyRole: "DEFENDANT", counts: [{ id: "c", title: "T", servedBy: "everyone" }], interrogatories: [{ id: "i", text: "Q", servedBy: 7 }] });
  assert.equal(data.counts[0].servedBy, "PLAINTIFF");
  assert.equal(data.interrogatories[0].servedBy, "DEFENDANT");
  assert.deepEqual(P.migrateCaseData({}), {});
  assert.equal(P.migrateCaseData(null), null);
});

test("migration only depends on the role at the time it runs: stored sides then survive a role switch", () => {
  const data = P.migrateCaseData(oldCase("PLAINTIFF"));
  data.partyRole = "DEFENDANT";
  P.migrateCaseData(data);
  assert.deepEqual(data.interrogatories.map(i => i.servedBy), ["PLAINTIFF", "PLAINTIFF"]);
  assert.deepEqual(P.filterBySide(data.interrogatories, "ours", data.partyRole), []);
  assert.equal(P.filterBySide(data.interrogatories, "theirs", data.partyRole).length, 2);
});

test("every demo case already carries a side and has a mix of both on each list", () => {
  for (const [key, demo] of Object.entries(DEMO_CASES)) {
    const d = demo.data;
    if (d.matterType) continue;   // a records matter (the farm) has no other side
    for (const list of ["timeline", "counts", "interrogatories", "documentRequests"]) {
      assert.ok(d[list].every(i => P.SIDES.includes(i.servedBy)), `${key} ${list} has a servedBy on every item`);
      const counts = P.sideCounts(d[list], d.partyRole);
      assert.ok(counts.ours > 0 && counts.theirs > 0, `${key} ${list}: ${JSON.stringify(counts)}`);
    }
    assert.ok(d.counts.filter(c => c.servedBy === "PLAINTIFF").length >= 3, `${key} keeps the complaint counts with the plaintiff`);
    const before = JSON.stringify(d);
    P.migrateCaseData(structuredClone(d));
    assert.equal(JSON.stringify(d), before);
    assert.deepEqual(P.migrateCaseData(structuredClone(d)), d, `${key} is unchanged by migration`);
    for (const kind of P.DISCOVERY_KINDS) {
      d[kind].forEach(i => assert.equal(i.status, P.normalizeDiscoveryStatus(kind, i.status, i.response), i.id));
    }
    assert.ok(P.awaitingOurResponse("interrogatories", d.interrogatories, d.partyRole).length > 0, `${key} has something for us to answer`);
  }
});

// --- other modules respect the side ------------------------------------------------------------------

test("the AI draft context numbers and shows only our side's events, as the requests for admission do", () => {
  const data = {
    partyRole: "DEFENDANT",
    counts: [{ title: "Count", description: "d", answer: "", servedBy: "PLAINTIFF" }],
    timeline: [
      { event: "Their event", status: "Pending", servedBy: "PLAINTIFF" },
      { event: "Our event", status: "Pending", servedBy: "DEFENDANT" },
      { event: "Old event with no side" }
    ]
  };
  const ctx = D.buildContext(data);
  assert.deepEqual(ctx.facts.map(f => [f.number, f.event]), [[1, "Our event"], [2, "Old event with no side"]]);
  assert.equal(ctx.counts.length, 1, "all counts stay, since the plaintiff's counts are what the defendant answers");
});

test("AI drafts are written on our side, whichever side that is", () => {
  const plaintiff = { partyRole: "PLAINTIFF", interrogatories: [] };
  D.addItems(plaintiff, "interrogatories", ["Q one"], () => "a");
  assert.equal(plaintiff.interrogatories[0].servedBy, "PLAINTIFF");
  const defendant = { partyRole: "DEFENDANT", documentRequests: [] };
  D.addItems(defendant, "documentRequests", ["R one"], () => "b");
  assert.deepEqual(defendant.documentRequests[0], { id: "b", text: "R one", response: "", servedBy: "DEFENDANT", status: "Pending" });
});

test("only our own interrogatories count against the limit and are sent as already drafted", async () => {
  const data = {
    partyRole: "PLAINTIFF",
    counts: [{ title: "T", description: "d", answer: "" }],
    interrogatories: [
      { id: "1", text: "Our question about the invoice", response: "", servedBy: "PLAINTIFF" },
      { id: "2", text: "Their question about the lease", response: "", servedBy: "DEFENDANT" }
    ]
  };
  let sent = "";
  const result = await D.draftItems({ kind: "interrogatories", caseData: data, ask: async (messages) => { sent = messages.map(m => m.content).join("\n"); return { items: [] }; } });
  assert.match(sent, /Our question about the invoice/);
  assert.doesNotMatch(sent, /Their question about the lease/);
  assert.equal(result.requested, 12);
});

test("answer ingest numbers and matches only the items it is given, so the other side's own events are left out", () => {
  const timeline = [
    { event: "Ours one", servedBy: "PLAINTIFF" },
    { event: "Theirs", servedBy: "DEFENDANT" },
    { event: "Ours two", servedBy: "PLAINTIFF" }
  ];
  const ours = (item) => P.isOurs(item, "PLAINTIFF");
  const refs = AI.timelineRefs(timeline, ours);
  assert.deepEqual(refs.map(r => [r.number, r.index, r.event]), [[1, 0, "Ours one"], [2, 2, "Ours two"]]);

  const counts = [
    { id: "a", title: "A", description: "d", servedBy: "PLAINTIFF" },
    { id: "b", title: "B", description: "d", servedBy: "DEFENDANT" },
    { id: "c", title: "C", description: "d", servedBy: "PLAINTIFF" }
  ];
  const cRefs = AI.countRefs(counts, ours);
  assert.deepEqual(cRefs.map(r => [r.number, r.index]), [[1, 0], [3, 2]], "counts keep their position in the whole list");
  assert.ok(cRefs.every(r => !("skip" in r)));
});

test("defenses aimed at the whole complaint go only on the counts that were read", () => {
  const caseData = {
    counts: [
      { id: "a", title: "A", description: "d", answer: "", servedBy: "PLAINTIFF" },
      { id: "b", title: "B", description: "d", answer: "", servedBy: "DEFENDANT" }
    ],
    timeline: []
  };
  const cRefs = AI.countRefs(caseData.counts, (c) => c.servedBy === "PLAINTIFF");
  const merged = { timeline: [], counts: [], generalDefenses: ["Statute of limitations"] };
  const changes = AI.proposeChanges(caseData, merged, { tRefs: [], cRefs });
  assert.deepEqual(changes.map(c => c.countId), ["a"]);
});
