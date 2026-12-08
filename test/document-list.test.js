// Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const DocumentList = require("../modules/document-list");

const pages = n => Array.from({ length: n }, () => ({}));
const caseData = {
  exhibits: [{ id: "Exhibit 1", pages: pages(2) }, { id: "Exhibit 2", pages: pages(5) }, { id: "Exhibit 10", pages: pages(1) }],
  answer: { pages: pages(3) },
  discoveryFiles: [{ id: "Interrogatories", pages: pages(4) }, { id: "Discovery 2", pages: pages(2) }]
};
const keys = list => list.map(i => `${i.kind}:${i.index}`);

test("items lists every document in category order", () => {
  const list = DocumentList.items(caseData);
  assert.deepEqual(keys(list), ["exhibit:0", "exhibit:1", "exhibit:2", "answer:0", "discovery:0", "discovery:1"]);
  assert.deepEqual(list[3], { kind: "answer", index: 0, label: "Answer", pages: 3 });
});

test("an answer with no pages and missing collections are left out", () => {
  assert.deepEqual(DocumentList.items({ answer: { pages: [] } }), []);
  assert.deepEqual(DocumentList.items(null), []);
});

test("counts per filter", () => {
  assert.deepEqual(DocumentList.counts(DocumentList.items(caseData)), { all: 6, exhibit: 3, answer: 1, discovery: 2 });
});

test("filter keeps one category", () => {
  const list = DocumentList.items(caseData);
  assert.deepEqual(keys(DocumentList.arrange(list, { filter: "discovery" })), ["discovery:0", "discovery:1"]);
  assert.deepEqual(keys(DocumentList.arrange(list, { filter: "nonsense" })), keys(list));
});

test("sort by name is natural and case-insensitive", () => {
  const list = DocumentList.items(caseData);
  assert.deepEqual(DocumentList.arrange(list, { sort: "name" }).map(i => i.label),
    ["Answer", "Discovery 2", "Exhibit 1", "Exhibit 2", "Exhibit 10", "Interrogatories"]);
});

test("sort by pages puts the longest first, ties in category order", () => {
  const list = DocumentList.items(caseData);
  assert.deepEqual(keys(DocumentList.arrange(list, { sort: "pages" })),
    ["exhibit:1", "discovery:0", "answer:0", "exhibit:0", "discovery:1", "exhibit:2"]);
});

test("arrange does not reorder the list it was given", () => {
  const list = DocumentList.items(caseData);
  const before = keys(list);
  DocumentList.arrange(list, { sort: "name" });
  assert.deepEqual(keys(list), before);
});

test("normalizeView falls back to the defaults", () => {
  assert.deepEqual(DocumentList.normalizeView(null), { filter: "all", sort: "category" });
  assert.deepEqual(DocumentList.normalizeView({ filter: "answer", sort: "pages" }), { filter: "answer", sort: "pages" });
  assert.deepEqual(DocumentList.normalizeView({ filter: "x", sort: "y" }), { filter: "all", sort: "category" });
});
