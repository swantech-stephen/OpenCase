const test = require("node:test");
const assert = require("node:assert/strict");
const CaseContext = require("../modules/case-context");

const big = n => ({
  counts: [{ title: "Breach", description: "d" }],
  timeline: Array.from({ length: n }, (_, i) => ({ date: "2024-01-01", event: `Fact number ${i + 1} about the roof ${"x".repeat(200)}` })),
  interrogatories: [{ text: "State your name.", response: "Jo" }],
  documentRequests: []
});

test("a small case keeps every item and adds no note", () => {
  const { text, cut } = CaseContext.sectionsText(big(5));
  assert.equal(cut, false);
  assert.equal(text.timeline.split("\n").length, 5);
  assert.match(text.interrogatories, /\[Response: Jo\]/);
  assert.equal(text.documentRequests, "None yet");
});

test("a huge case stays inside the budget, keeps small lists whole and says how many facts it left out", () => {
  const { text, cut, fitted } = CaseContext.sectionsText(big(3000));
  const total = Object.values(text).reduce((n, t) => n + t.length, 0);
  assert.equal(cut, true);
  assert.ok(total < CaseContext.BUDGET + 2000, `context is ${total} characters`);
  assert.equal(fitted.counts.shown, 1);
  assert.ok(fitted.timeline.shown > 50 && fitted.timeline.shown < 3000);
  assert.match(text.timeline, new RegExp(`${3000 - fitted.timeline.shown} more facts not shown .*read_case_items \\(section "timeline", from ${fitted.timeline.shown + 1}\\)`));
});

test("read pages through a section and searches by words", () => {
  const c = big(300);
  const page = CaseContext.read(c, "timeline", { from: 101, limit: 10 });
  assert.equal(page.shown, 10);
  assert.match(page.items[0], /^- \[101\] .*Fact number 101 /);
  assert.match(page.more, /from 111/);
  const hit = CaseContext.read(c, "timeline", { query: "number 250 roof" });
  assert.equal(hit.matched, 1);
  assert.match(hit.items[0], /\[250\]/);
  assert.match(CaseContext.read(c, "nope").error, /Unknown section/);
});

test("discovery lines say whose request it is and use the number the app shows, counted per side", () => {
  const c = {
    partyRole: "PLAINTIFF",
    interrogatories: [
      { text: "Our first", servedBy: "PLAINTIFF" },
      { text: "Their first", servedBy: "DEFENDANT", response: "Yes" },
      { text: "Our second", servedBy: "PLAINTIFF" },
      { text: "Their fifth", servedBy: "DEFENDANT", number: 5 }
    ],
    documentRequests: [{ text: "Their RFP 3", servedBy: "DEFENDANT", number: 3 }]
  };
  assert.deepEqual(CaseContext.lines(c, "interrogatories"), [
    "- Our Interrogatory No. 1: Our first [Needs answer]",
    "- Their Interrogatory No. 1: Their first [Response: Yes]",
    "- Our Interrogatory No. 2: Our second [Needs answer]",
    "- Their Interrogatory No. 5: Their fifth [Needs answer]"
  ]);
  assert.deepEqual(CaseContext.lines(c, "documentRequests"), ["- Their Document Request No. 3: Their RFP 3 [Needs response]"]);
});

test("a single huge item is shown cut short, and query matches page with from", () => {
  const c = { timeline: [{ date: "2025-01-01", event: "x".repeat(20000) }, { date: "2025-01-02", event: "small" }] };
  const r = CaseContext.read(c, "timeline");
  assert.equal(r.shown, 1);
  assert.ok(r.items[0].length <= 12001 && r.items[0].endsWith("…"));
  assert.match(r.more, /from 2/);
  assert.equal(CaseContext.read(c, "timeline", { from: 2 }).items.length, 1);
  const many = big(300);
  const first = CaseContext.read(many, "timeline", { query: "fact number", limit: 5 });
  assert.equal(first.matched, 300);
  assert.match(first.more, /from 6 with the same query/);
  const next = CaseContext.read(many, "timeline", { query: "fact number", limit: 5, from: 6 });
  assert.match(next.items[0], /^- \[6\] /);
});
