// Run with: npm test
// DocSweep (#594): page ranges sized to the model, quotes checked against the pages, findings merged.
const test = require("node:test");
const assert = require("node:assert/strict");
const DocSweep = require("../modules/doc-sweep");

const pages = n => Array.from({ length: n }, (_, i) => ({ rawText: `Page ${i + 1}. ${"filler words here ".repeat(100)}` }));

test("ranges cover every page, overlap by one, and size to the model's context", () => {
  assert.deepEqual(DocSweep.ranges(10, 4), [{ from: 1, to: 4 }, { from: 4, to: 7 }, { from: 7, to: 10 }]);
  assert.deepEqual(DocSweep.ranges(3, 1), [{ from: 1, to: 1 }, { from: 2, to: 2 }, { from: 3, to: 3 }]);
  assert.deepEqual(DocSweep.ranges(0, 5), []);
  const covered = new Set(DocSweep.ranges(120, 9).flatMap(r => Array.from({ length: r.to - r.from + 1 }, (_, i) => r.from + i)));
  assert.equal(covered.size, 120);
  assert.equal(DocSweep.rangeSize(pages(50), 0), 8);
  assert.ok(DocSweep.rangeSize(pages(50), 8192) < DocSweep.rangeSize(pages(50), 32768));
  assert.equal(DocSweep.rangeSize(pages(50), 2000000), 25);
});

test("a quote must be on the pages given: moved to the right page, or dropped", () => {
  const part = [{ rawText: "Roof inspected on May 2 by J. Roofer." }, { rawText: "Invoice 1042 sent." }];
  const out = DocSweep.clean({ items: [
    { page: 11, quote: "Roof  inspected on May 2 by J. Roofer.", what: "Inspection" },
    { page: 11, quote: "Invoice 1042 sent", what: "Invoice" },          // really page 12
    { page: 12, quote: "The roof was replaced in 2019.", what: "Invented" },
    { page: 12, quote: "", what: "Empty" }
  ] }, { pages: part, from: 11 });
  assert.deepEqual(out.items.map(i => i.page), [11, 12]);
  assert.equal(out.dropped, 2);
  assert.deepEqual(DocSweep.clean("not json", { pages: part, from: 1 }), { items: [], dropped: 0 });
});

test("merge keeps one of the same quote found by two overlapping ranges, the longer when one holds the other", () => {
  const merged = DocSweep.merge([
    [{ page: 4, quote: "Roof inspected on May 2", what: "a" }, { page: 2, quote: "Invoice 1042", what: "b" }],
    [{ page: 4, quote: "Roof inspected on May 2 by J. Roofer.", what: "c" }, { page: 9, quote: "Demand letter", what: "d" }]
  ]);
  assert.deepEqual(merged.map(m => [m.page, m.what]), [[2, "b"], [4, "c"], [9, "d"]]);
});

test("each range's request labels its pages with their real numbers", () => {
  const m = DocSweep.messages({ question: "roof inspections", label: "Exhibit 4", pages: [{ rawText: "A" }, { rawText: "" }], from: 31 });
  assert.match(m[1].content, /=== Exhibit 4, Pg 31 ===\nA/);
  assert.match(m[1].content, /=== Exhibit 4, Pg 32 ===\n\(no text on this page\)/);
  assert.match(m[1].content, /Pages 31–32 of Exhibit 4/);
});
