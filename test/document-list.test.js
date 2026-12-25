// Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const DocumentList = require("../modules/document-list");
const CaseDocs = require("../modules/case-documents");

const pages = n => Array.from({ length: n }, () => ({}));

/** The same case in the older shape (three lists) */
const legacyCase = () => ({
  exhibits: [{ id: "Exhibit 1", pages: pages(2) }, { id: "Exhibit 2", pages: pages(5) }, { id: "Exhibit 10", pages: pages(1) }],
  answer: { pages: pages(3) },
  discoveryFiles: [{ id: "Interrogatories", pages: pages(4) }, { id: "Discovery 2", pages: pages(2) }]
});

/** ...and as tagged documents, with custom tags and the answer in the middle of the list */
function taggedCase() {
  const data = CaseDocs.migrate(legacyCase());
  const [e1, e2, e3, ans, d1, d2] = data.documents;
  data.documents = [e1, ans, e2, d1, e3, d2];
  CaseDocs.addTag(data, e2, "Medical");
  CaseDocs.addTag(data, d1, "medical");
  CaseDocs.addTag(data, e1, "Key");
  CaseDocs.addTag(data, e1, "Medical");
  return data;
}

const keys = list => list.map(i => `${i.kind}:${i.index}`);

test("items lists every document, numbering each kind separately", () => {
  const list = DocumentList.items(taggedCase());
  assert.deepEqual(keys(list), ["exhibit:0", "answer:0", "exhibit:1", "discovery:0", "exhibit:2", "discovery:1"]);
  assert.deepEqual(list[0], { kind: "exhibit", index: 0, label: "Exhibit 1", pages: 2, tags: ["Key", "Medical"], order: 0 });
});

test("the older shape gives the same documents", () => {
  assert.deepEqual(keys(DocumentList.items(legacyCase())), ["exhibit:0", "exhibit:1", "exhibit:2", "answer:0", "discovery:0", "discovery:1"]);
});

test("an answer with no pages and missing collections are left out", () => {
  assert.deepEqual(DocumentList.items({ answer: { pages: [] } }), []);
  assert.deepEqual(DocumentList.items({ documents: [{ tags: ["answer"], pages: [] }] }), []);
  assert.deepEqual(DocumentList.items(null), []);
});

test("counts per category", () => {
  assert.deepEqual(DocumentList.counts(DocumentList.items(taggedCase())), { all: 6, exhibit: 3, answer: 1, complaint: 0, discovery: 2 });
});

test("category sort groups by kind in saved order, whatever the list order", () => {
  const list = DocumentList.items(taggedCase());
  assert.deepEqual(keys(DocumentList.arrange(list)), ["exhibit:0", "exhibit:1", "exhibit:2", "answer:0", "discovery:0", "discovery:1"]);
});

test("filter by category or by custom tag, case-insensitive", () => {
  const list = DocumentList.items(taggedCase());
  assert.deepEqual(keys(DocumentList.arrange(list, { filter: "discovery" })), ["discovery:0", "discovery:1"]);
  assert.deepEqual(keys(DocumentList.arrange(list, { filter: "tag:medical" })), ["exhibit:0", "exhibit:1", "discovery:0"]);
  assert.deepEqual(keys(DocumentList.arrange(list, { filter: "tag:nothing" })), []);
});

test("sort by name is natural; by pages puts the longest first", () => {
  const list = DocumentList.items(taggedCase());
  assert.deepEqual(DocumentList.arrange(list, { sort: "name" }).map(i => i.label),
    ["Answer", "Discovery 2", "Exhibit 1", "Exhibit 2", "Exhibit 3", "Interrogatories"]);
  // Natural order: "Exhibit 2" before "Exhibit 10" (older saved cases can still carry such names)
  assert.deepEqual(DocumentList.arrange(DocumentList.items(legacyCase()), { sort: "name", filter: "exhibit" }).map(i => i.label),
    ["Exhibit 1", "Exhibit 2", "Exhibit 10"]);
  assert.deepEqual(keys(DocumentList.arrange(list, { sort: "pages" })),
    ["exhibit:1", "discovery:0", "answer:0", "exhibit:0", "discovery:1", "exhibit:2"]);
});

test("sort by tag groups by first tag A–Z, untagged last", () => {
  const list = DocumentList.items(taggedCase());
  // Exhibit 1 is "Key" (before "Medical"), then the Medical ones, then the untagged in category order
  assert.deepEqual(keys(DocumentList.arrange(list, { sort: "tag" })),
    ["exhibit:0", "exhibit:1", "discovery:0", "exhibit:2", "answer:0", "discovery:1"]);
});

test("arrange does not reorder the list it was given", () => {
  const list = DocumentList.items(taggedCase());
  const before = keys(list);
  DocumentList.arrange(list, { sort: "name" });
  assert.deepEqual(keys(list), before);
});

test("normalizeView falls back to the defaults and drops filters for tags that are gone", () => {
  assert.deepEqual(DocumentList.normalizeView(null), { filter: "all", sort: "category", layout: "cards", size: "m", wide: false, open: "" });
  assert.deepEqual(DocumentList.normalizeView({ filter: "answer", sort: "tag", layout: "cards", size: "m", wide: false, open: "" }), { filter: "answer", sort: "tag", layout: "cards", size: "m", wide: false, open: "" });
  assert.deepEqual(DocumentList.normalizeView({ filter: "x", sort: "y", layout: "cards", size: "m", wide: false, open: "" }), { filter: "all", sort: "category", layout: "cards", size: "m", wide: false, open: "" });
  assert.deepEqual(DocumentList.normalizeView({ filter: "tag:medical" }, ["Medical"]), { filter: "tag:Medical", sort: "category", layout: "cards", size: "m", wide: false, open: "" });
  assert.deepEqual(DocumentList.normalizeView({ filter: "tag:Old" }, ["Medical"]), { filter: "all", sort: "category", layout: "cards", size: "m", wide: false, open: "" });
});

test("normalizeView keeps a known layout, tile size, the wide panel and the open document", () => {
  const v = DocumentList.normalizeView({ layout: "grid", size: "l", wide: true, open: "exhibit:2" });
  assert.deepEqual([v.layout, v.size, v.wide, v.open], ["grid", "l", true, "exhibit:2"]);
  const bad = DocumentList.normalizeView({ layout: "wall", size: "xl", wide: "yes", open: "exhibit:x" });
  assert.deepEqual([bad.layout, bad.size, bad.wide, bad.open], ["cards", "m", false, ""]);
  assert.deepEqual(DocumentList.LAYOUTS.map(l => l.value), ["cards", "list", "grid", "pages"]);
  assert.equal(DocumentList.keyOf({ kind: "discovery", index: 3 }), "discovery:3");
});
