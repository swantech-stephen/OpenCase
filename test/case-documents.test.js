// Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const CaseDocs = require("../modules/case-documents");

const pages = (id, n) => Array.from({ length: n }, (_, i) => ({ pageLabel: `${id}, Pg ${i + 1}`, rawText: `${id} page ${i + 1}` }));

/** A case saved before documents existed */
function legacyCase() {
  return {
    caseInfo: { plaintiff: "A" },
    exhibits: [
      { id: "Exhibit 1", pages: pages("Exhibit 1", 2), batesStart: "PLTF-000001", batesEnd: "PLTF-000002", userDescription: "contract" },
      { id: "Exhibit 2", pages: pages("Exhibit 2", 1) }
    ],
    answer: { id: "Answer", pages: pages("Answer", 3), readAt: "2026-01-01T00:00:00Z" },
    discoveryFiles: [
      { id: "Exhibit 1", pages: pages("Exhibit 1", 1) }, // older uploads named discovery files like exhibits
      { id: "Interrogatories", pages: pages("Interrogatories", 2), ingestedAt: "2026-02-01" }
    ],
    timeline: []
  };
}

test("accessors read the older shape without changing it", () => {
  const data = legacyCase();
  assert.equal(CaseDocs.exhibits(data).length, 2);
  assert.equal(CaseDocs.answer(data), data.answer);
  assert.equal(CaseDocs.discovery(data)[1], data.discoveryFiles[1]);
  assert.equal(CaseDocs.all(data).length, 5);
  assert.ok(Array.isArray(data.exhibits));
  assert.equal(data.documents, undefined);
});

test("migrate moves the three lists into documents with standard tags, keeping every field", () => {
  const data = legacyCase();
  const ex1 = data.exhibits[0];
  CaseDocs.migrate(data);
  assert.equal(data.exhibits, undefined);
  assert.equal(data.answer, undefined);
  assert.equal(data.discoveryFiles, undefined);
  assert.deepEqual(data.documents.map(d => [d.id, d.tags[0]]), [
    ["Exhibit 1", "evidence"], ["Exhibit 2", "evidence"], ["Answer", "answer"], ["Discovery 1", "discovery"], ["Interrogatories", "discovery"]
  ]);
  assert.equal(data.documents[0], ex1, "the same object, so nothing is lost");
  assert.equal(ex1.userDescription, "contract");
  assert.equal(ex1.batesStart, "PLTF-000001");
  assert.equal(CaseDocs.answer(data).readAt, "2026-01-01T00:00:00Z");
  assert.equal(CaseDocs.discovery(data)[0].pages[0].pageLabel, "Discovery 1, Pg 1");
  assert.equal(CaseDocs.discovery(data)[1].ingestedAt, "2026-02-01");
  assert.deepEqual(data.documentTags, []);
});

test("migrate is safe to run again and survives a JSON round trip", () => {
  const data = CaseDocs.migrate(legacyCase());
  const once = JSON.stringify(data);
  CaseDocs.migrate(data);
  assert.equal(JSON.stringify(data), once);
  const reloaded = CaseDocs.migrate(JSON.parse(once));
  assert.equal(JSON.stringify(reloaded), once);
});

test("migrate handles empty, partial and odd cases", () => {
  assert.deepEqual(CaseDocs.migrate({}).documents, []);
  assert.deepEqual(CaseDocs.migrate({ answer: { pages: [] } }).documents, [], "an empty answer was never shown");
  const odd = CaseDocs.migrate({ exhibits: [null, { pages: [{}] }, "x"] });
  assert.deepEqual(odd.documents.map(d => d.id), ["Exhibit 1"]);
  assert.equal(CaseDocs.migrate(null), null);
});

test("a case with documents and leftover old lists keeps both", () => {
  const data = { documents: [{ id: "Exhibit 1", tags: ["evidence"], pages: [{}] }], exhibits: [{ pages: [{}] }] };
  CaseDocs.migrate(data);
  assert.deepEqual(data.documents.map(d => d.id), ["Exhibit 1", "Exhibit 2"]);
});

test("two answers are merged into one", () => {
  const data = { documents: [
    { tags: ["answer"], pages: pages("Answer", 1) },
    { tags: ["evidence"], pages: pages("x", 1) },
    { tags: ["answer"], pages: pages("Answer", 2) }
  ] };
  CaseDocs.migrate(data);
  assert.equal(CaseDocs.ofKind(data, "answer").length, 1);
  assert.deepEqual(CaseDocs.answer(data).pages.map(p => p.pageLabel), ["Answer, Pg 1", "Answer, Pg 2", "Answer, Pg 3"]);
});

test("tags are put in order: one standard tag first, custom tags once", () => {
  const doc = { tags: ["Key", "discovery", "key", " Medical ", "evidence", "#Hot#"], pages: [] };
  CaseDocs.normalizeDocTags(doc);
  assert.deepEqual(doc.tags, ["discovery", "Key", "Medical", "Hot"]);
  assert.equal(CaseDocs.kindOf(doc), "discovery");
  assert.equal(CaseDocs.kindOf({}), "exhibit");
  assert.equal(CaseDocs.kindOf({ tags: ["Exhibit"] }), "exhibit");
});

test("add numbers new documents; an added answer joins the existing one", () => {
  const data = CaseDocs.migrate({});
  CaseDocs.add(data, { pages: [{}, {}] }, "exhibit");
  CaseDocs.add(data, { pages: [{}] }, "exhibit");
  CaseDocs.add(data, { pages: [{}] }, "answer");
  const holder = CaseDocs.add(data, { pages: [{}, {}] }, "answer");
  assert.deepEqual(CaseDocs.exhibits(data).map(d => d.id), ["Exhibit 1", "Exhibit 2"]);
  assert.equal(holder, CaseDocs.answer(data));
  assert.equal(CaseDocs.answer(data).pages.length, 3);
  assert.equal(data.documents.length, 3);
});

test("move swaps neighbours of the same kind, skipping other kinds", () => {
  const data = CaseDocs.migrate(legacyCase());
  // Put the answer between the two exhibits
  const [e1, e2, ans] = data.documents;
  data.documents.splice(0, 3, e1, ans, e2);
  assert.equal(CaseDocs.move(data, "exhibit", 0, 1), true);
  assert.deepEqual(data.documents.slice(0, 3), [e2, ans, e1]);
  assert.equal(e2.id, "Exhibit 1");
  assert.equal(e1.pages[1].pageLabel, "Exhibit 2, Pg 2");
  assert.equal(CaseDocs.move(data, "exhibit", 1, 1), false);
});

test("remove renumbers the exhibits after it", () => {
  const data = CaseDocs.migrate(legacyCase());
  const second = CaseDocs.exhibits(data)[1];
  assert.equal(CaseDocs.remove(data, CaseDocs.exhibits(data)[0]), true);
  assert.equal(second.id, "Exhibit 1");
  assert.equal(CaseDocs.remove(data, {}), false);
});

test("setKind moves a document between categories, dropping Bates numbers", () => {
  const data = CaseDocs.migrate(legacyCase());
  const ex1 = CaseDocs.exhibits(data)[0];
  ex1.pages[0].batesNumber = "PLTF-000001";
  CaseDocs.addTag(data, ex1, "Key");
  CaseDocs.setKind(data, ex1, "discovery");
  assert.equal(CaseDocs.kindOf(ex1), "discovery");
  assert.deepEqual(ex1.tags, ["discovery", "Key"], "custom tags stay");
  assert.equal(ex1.batesStart, undefined);
  assert.equal(ex1.pages[0].batesNumber, undefined);
  assert.equal(ex1.id, "Discovery 3");
  assert.equal(ex1.pages[1].pageLabel, "Discovery 3, Pg 2");
  assert.equal(CaseDocs.exhibits(data)[0].id, "Exhibit 1", "the next exhibit moves up");

  // Back to evidence: numbered at the end
  CaseDocs.setKind(data, ex1, "exhibit");
  assert.equal(ex1.id, "Exhibit 2");
});

test("setKind to answer adds the pages to an existing answer", () => {
  const data = CaseDocs.migrate(legacyCase());
  const ex2 = CaseDocs.exhibits(data)[1];
  CaseDocs.addTag(data, ex2, "Late");
  const holder = CaseDocs.setKind(data, ex2, "answer");
  assert.equal(holder, CaseDocs.answer(data));
  assert.equal(holder.pages.length, 4);
  assert.equal(holder.pages[3].pageLabel, "Answer, Pg 4");
  assert.ok(CaseDocs.hasTag(holder, "late"));
  assert.ok(!data.documents.includes(ex2));
});

test("setKind to answer with no answer makes the document the answer", () => {
  const data = CaseDocs.migrate({ exhibits: [{ pages: [{}], readAt: "x" }] });
  const doc = CaseDocs.exhibits(data)[0];
  assert.equal(CaseDocs.setKind(data, doc, "answer"), doc);
  assert.equal(doc.id, "Answer");
  assert.equal(doc.readAt, undefined, "not read yet as an answer");
});

test("custom tags: add, reuse spelling, refuse standard names, remove", () => {
  const data = CaseDocs.migrate(legacyCase());
  const [a, b] = CaseDocs.exhibits(data);
  assert.deepEqual(CaseDocs.addTag(data, a, "Medical records"), { ok: true, name: "Medical records" });
  assert.deepEqual(CaseDocs.addTag(data, b, "medical RECORDS"), { ok: true, name: "Medical records" });
  assert.deepEqual(CaseDocs.addTag(data, a, "medical records"), { ok: false, reason: "duplicate" });
  assert.deepEqual(CaseDocs.addTag(data, a, "Discovery"), { ok: false, reason: "standard" });
  assert.deepEqual(CaseDocs.addTag(data, a, "  "), { ok: false, reason: "empty" });
  assert.equal(data.documentTags.length, 1);
  assert.ok(CaseDocs.TAG_COLORS.includes(data.documentTags[0].color));
  assert.equal(CaseDocs.removeTag(data, a, "evidence"), false, "standard tags stay");
  assert.equal(CaseDocs.removeTag(data, a, "MEDICAL records"), true);
  assert.deepEqual(a.tags, ["evidence"]);
});

test("rename merges into an existing tag; delete removes it everywhere", () => {
  const data = CaseDocs.migrate(legacyCase());
  const [a, b] = CaseDocs.exhibits(data);
  CaseDocs.addTag(data, a, "Key");
  CaseDocs.addTag(data, b, "Important");
  CaseDocs.addTag(data, a, "Important");
  assert.deepEqual(CaseDocs.renameTag(data, "important", "Key"), { ok: true, name: "Key" });
  assert.deepEqual(a.tags, ["evidence", "Key"]);
  assert.deepEqual(b.tags, ["evidence", "Key"]);
  assert.deepEqual(data.documentTags.map(d => d.name), ["Key"]);
  assert.deepEqual(CaseDocs.renameTag(data, "Key", "Answer"), { ok: false, reason: "standard" });
  assert.deepEqual(CaseDocs.renameTag(data, "Key", "Hot"), { ok: true, name: "Hot" });
  assert.ok(CaseDocs.hasTag(a, "hot"));
  assert.equal(CaseDocs.setTagColor(data, "hot", "red"), true);
  assert.equal(CaseDocs.tagColor(data, "Hot"), "red");
  assert.equal(CaseDocs.setTagColor(data, "hot", "chartreuse"), false);
  assert.equal(CaseDocs.deleteTag(data, "Hot"), true);
  assert.deepEqual(a.tags, ["evidence"]);
  assert.deepEqual(data.documentTags, []);
});

test("tagSummary lists the standard tags then custom tags with counts", () => {
  const data = CaseDocs.migrate(legacyCase());
  CaseDocs.addTag(data, CaseDocs.exhibits(data)[0], "zeta");
  CaseDocs.addTag(data, CaseDocs.answer(data), "Alpha");
  CaseDocs.addTag(data, CaseDocs.exhibits(data)[1], "alpha");
  const summary = CaseDocs.tagSummary(data);
  assert.deepEqual(summary.map(s => [s.name, s.count, s.standard]), [
    ["evidence", 2, true], ["answer", 1, true], ["discovery", 2, true], ["complaint", 0, true], ["Alpha", 2, false], ["zeta", 1, false]
  ]);
});
