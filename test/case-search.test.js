// Run with: npm test
// The Ctrl+F search over case data (issue #65): matching, snippets, grouping, caps and navigation targets.
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../modules/case-search");
const { DEMO_CASES } = require("../modules/demo-cases");

const sample = () => ({
  exhibits: [{
    id: "Exhibit 1", userDescription: "Photo of the Roof damage", attorneyDescription: "", description: "",
    pages: [{ pageLabel: "Exhibit 1, Pg 1", rawText: "The roof leaked.\n\nThe   ROOF   was replaced in May.", sourceFile: "roof.jpg" }]
  }],
  clerkCalendarEvents: [{ title: "Hearing on roof claim", date: "2026-03-01", type: "Hearing", location: "Courtroom 4" }],
  caseInfo: { plaintiff: "Roofing Co", county: "Fulton County" },
  timeline: [{ date: "Oct 12, 2025", event: "Roof inspected", response: "" }],
  counts: [{ title: "Breach", description: "Defendant failed to fix the roof", answer: "" }],
  relief: "Damages\nRoof replacement costs",
  interrogatories: [{ text: "Who inspected the roof?", response: "A contractor" }],
  drafts: [{ id: "d1", title: "Complaint", html: "<p>The <b>roof</b> &amp; gutters</p><p>Second</p>" }]
});

test("finds text case-insensitively across areas, in on-screen order", () => {
  const r = S.search(sample(), "ROOF");
  assert.deepEqual(r.groups.map(g => g.id), ["exhibits", "clerkCalendar", "drafts", "caseInfo", "timeline", "counts", "relief", "interrogatories"]);
  assert.equal(r.groups[0].scope, "Sidebar");
  assert.equal(r.groups[1].scope, "Workspace");
  assert.equal(r.total, r.shown);
  assert.equal(r.hidden, 0);
});

test("each match is its own result, with whitespace runs treated as one space", () => {
  const ex = S.search(sample(), "the roof").groups.find(g => g.id === "exhibits");
  // "The roof leaked." and "The   ROOF   was" (collapsed), but not the description ("the Roof damage" has no "the roof")
  const pageHits = ex.results.filter(x => x.field === "Page text");
  assert.equal(pageHits.length, 2);
  assert.equal(pageHits[1].snippet.match, "The ROOF");
});

test("a snippet separates the match so the widget can highlight it, and shortens long text", () => {
  const text = "x".repeat(200) + " needle " + "y".repeat(200);
  const s = S.makeSnippet(text, 201, 6);
  assert.equal(s.match, "needle");
  assert.ok(s.before.startsWith("…") && s.after.endsWith("…"));
  assert.ok(s.before.length < 70 && s.after.length < 70);
  const whole = S.makeSnippet("short needle here", 6, 6);
  assert.deepEqual(whole, { before: "short ", match: "needle", after: " here" });
});

test("targets say where to navigate", () => {
  const r = S.search(sample(), "roof");
  const by = (id) => r.groups.find(g => g.id === id).results[0].target;
  assert.deepEqual(by("exhibits"), { area: "exhibits", doc: 0 });
  assert.deepEqual(r.groups[0].results.find(x => x.field === "Page text").target, { area: "exhibits", doc: 0, page: 0 });
  assert.deepEqual(by("timeline"), { area: "timeline", index: 0 });
  assert.deepEqual(by("counts"), { area: "counts", index: 0 });
  assert.deepEqual(by("interrogatories"), { area: "interrogatories", index: 0 });
  assert.deepEqual(by("caseInfo"), { area: "caseInfo", field: "plaintiff" });
  assert.deepEqual(by("relief"), { area: "relief" });
  assert.equal(by("drafts").id, "d1");
});

test("draft HTML is searched as text, not markup", () => {
  assert.equal(S.htmlToText("<p>The <b>roof</b> &amp; gutters</p><p>Second</p>").replace(/\s+/g, " ").trim(), "The roof & gutters Second");
  assert.equal(S.search(sample(), "<b>").total, 0);
  assert.ok(S.search(sample(), "roof & gutters").total === 1);
});

test("queries shorter than two characters, empty queries and empty cases find nothing", () => {
  assert.equal(S.search(sample(), "r").total, 0);
  assert.equal(S.search(sample(), "   ").total, 0);
  assert.equal(S.search(sample(), "").groups.length, 0);
  assert.equal(S.search({}, "roof").total, 0);
  assert.equal(S.search(null, "roof").total, 0);
  assert.equal(S.search(sample(), undefined).total, 0);
});

test("a query with regex characters is matched literally", () => {
  const c = { relief: "Pay $5,000 (five thousand) [now]" };
  assert.equal(S.search(c, "$5,000 (five").total, 1);
  assert.equal(S.search(c, "[now]").total, 1);
  assert.equal(S.search(c, ".*").total, 0);
});

test("hundreds of matches are capped per area and overall, and counted as hidden", () => {
  const c = { timeline: Array.from({ length: 500 }, (_, i) => ({ date: "", event: `Event ${i} about the widget` })), relief: "widget" };
  const r = S.search(c, "widget");
  assert.equal(r.total, 501);
  const tl = r.groups.find(g => g.id === "timeline");
  assert.equal(tl.results.length, 12);
  assert.equal(tl.total, 500);
  assert.equal(tl.hidden, 488);
  assert.equal(r.shown + r.hidden, r.total);
  // Asking for more of one area shows more of it
  const more = S.search(c, "widget", { perGroupById: { timeline: 100 } });
  assert.equal(more.groups.find(g => g.id === "timeline").results.length, 100);
  assert.equal(S.search(c, "widget", { limit: 5 }).shown, 5);
});

test("one very long page does not flood the list", () => {
  const c = { exhibits: [{ id: "Exhibit 1", pages: [{ rawText: "term ".repeat(5000) }] }] };
  const r = S.search(c, "term");
  assert.equal(r.groups[0].results.length, 5);
  assert.ok(r.total <= 200);
});

test("a demo case is searchable and every result points at an item that exists", () => {
  const demo = DEMO_CASES.pigs.data;
  const r = S.search(demo, "the");
  assert.ok(r.total > 0);
  for (const g of r.groups) for (const x of g.results) {
    assert.ok(x.snippet.match.toLowerCase() === "the");
    if (x.target.area === "exhibits") assert.ok(demo.exhibits[x.target.doc]);
  }
});

test("pages with missing or odd data do not throw", () => {
  const c = { exhibits: [null, { pages: [null, {}, { rawText: 7 }] }], timeline: [null], counts: [null], drafts: [null], relief: ["a", "b"] };
  assert.doesNotThrow(() => S.search(c, "ab"));
  assert.equal(S.search(c, "a\nb").total, 1);
});

test("searches people, damages lines and case board notes, and labels discovery by served number (#171)", () => {
  const c = {
    partyRole: "DEFENDANT",
    people: [{ id: "p", name: "Mortimer Beane", role: "Witness", aliases: ["bean seller"] }, { id: "q", name: "Bean proposal", proposed: true }],
    damages: { lines: [{ id: "d", description: "Bean replacement", category: "Out-of-pocket", amount: 100 }] },
    board: { notes: [{ id: "note1", text: "Ask about the beans" }], cards: [{ id: "c9", type: "note", key: "note1" }] },
    documentRequests: [{ text: "All bean invoices", servedBy: "PLAINTIFF", number: 7 }]
  };
  const r = S.search(c, "bean");
  const byArea = Object.fromEntries(r.groups.map(g => [g.id, g.results]));
  assert.deepEqual(byArea.people.map(x => x.label), ["Mortimer Beane", "Mortimer Beane"]);
  assert.equal(byArea.damages[0].target.index, 0);
  assert.deepEqual(byArea.board[0].target, { area: "board", id: "c9" });
  assert.equal(byArea.documentRequests[0].label, "Request No. 7");
});

test("no exact phrase: the places that have all of its words, in any order, are shown and marked loose", () => {
  const cd = { timeline: [{ event: "The landlord refused to repair the leaking roof in April.", date: "2025-04-01" }], interrogatories: [], documentRequests: [] };
  assert.equal(S.search(cd, "leaking roof").loose, undefined);
  const r = S.search(cd, "roof leaks landlord");
  assert.equal(r.loose, true);
  assert.equal(r.total, 1);
  assert.equal(S.search(cd, "roof zebra").total, 0);
});

test("searchMany looks through several matters and says which has it (#1371)", () => {
  const S = require("../modules/case-search");
  const farm = { caseInfo: {}, matterType: "farm", timeline: [{ date: "Mar 1, 2026", event: "Signed the pasture lease with Farmer Brown." }], exhibits: [{ id: "Exhibit 1", description: "Tractor title", pages: [{ pageLabel: "Exhibit 1, Pg 1", rawText: "CERTIFICATE OF TITLE utility tractor serial 4512" }] }] };
  const suit = { caseInfo: { plaintiff: "Piper", defendant: "Hall" }, timeline: [{ date: "Jun 3, 2026", event: "The tractor blocked the hall door." }, { date: "Jun 4, 2026", event: "Sent the invoice." }] };
  const out = S.searchMany([{ id: 7, name: "The farm", data: farm }, { id: -2, name: "Piper v. Hall", data: suit }, { id: 9, name: "Broken", data: null }, null], "tractor");
  assert.equal(out.query, "tractor");
  assert.deepEqual(out.matters.map(m => [m.id, m.name, m.total]), [[7, "The farm", 2], [-2, "Piper v. Hall", 1]]);
  assert.equal(out.total, 3);
  const hit = out.matters[1].results[0];
  assert.equal(hit.snippet.match.toLowerCase(), "tractor");
  assert.ok(hit.group && hit.label && hit.result.target, "each result can be gone to");
  // The phrase itself comes before a matter that only has the words apart
  const loose = S.searchMany([{ id: 1, name: "A", data: suit }, { id: 2, name: "B", data: farm }], "lease pasture");
  assert.deepEqual(loose.matters.map(m => [m.id, m.loose]), [[2, true]]);
  // Too short a query, or nothing to search
  assert.deepEqual(S.searchMany([{ id: 1, name: "A", data: suit }], "a").matters, []);
  assert.deepEqual(S.searchMany(null, "tractor"), { query: "tractor", total: 0, matters: [] });
  assert.equal(S.searchMany([{ id: 1, name: " ", data: suit }], "invoice").matters[0].name, "Untitled");
});

test("searchMany carries who shared a matter", () => {
  const data = { timeline: [{ date: "2026-01-02", event: "The well pump was replaced" }] };
  const out = S.searchMany([{ id: 1, name: "Mine", data }, { id: 2, name: "Theirs", data, sharedBy: "a@example.test" }], "well pump");
  assert.deepStrictEqual(out.matters.map(m => [m.name, m.sharedBy]), [["Mine", undefined], ["Theirs", "a@example.test"]]);
  assert.ok(!("sharedBy" in out.matters[0]));
});
