// Duplicate documents (#124)
const test = require("node:test");
const assert = require("node:assert/strict");
const DF = require("../modules/duplicate-files");

const H1 = "a".repeat(64), H2 = "b".repeat(64), H3 = "c".repeat(64);
const text = "This lease agreement is made between the landlord and the tenant for the property at 12 Oak Street, Atlanta.";
const page = (sha, rawText = "") => ({ sourceFile: "f", rawText, original: { sha256: sha } });
const caseData = () => ({
  documents: [
    { id: "Exhibit 1", tags: ["exhibit"], pages: [page(H1, text)] },
    { id: "Exhibit 2", tags: ["exhibit"], pages: [page(H2, "A photo.")] },
    { id: "Exhibit 3", tags: ["exhibit"], pages: [page(H3, text.toUpperCase() + "  ")] },       // a re-scan: same words
    { id: "Exhibit 4", tags: ["exhibit"], pages: [page(H2, "A photo.")] }                       // the same file again
  ]
});

test("finds a document by the hash of a file already uploaded", () => {
  assert.equal(DF.findByHash(caseData(), H2.toUpperCase()).label, "Exhibit 2");
  assert.equal(DF.findByHash(caseData(), "d".repeat(64)), null);
  assert.equal(DF.findByHash(caseData(), "nope"), null);
});

test("groups the same file and the same text, and lists a document's copies", () => {
  const g = DF.groups(caseData());
  assert.deepEqual(g.map(x => [x.reason, x.docs.map(d => d.label)]), [["same file", ["Exhibit 2", "Exhibit 4"]], ["same text", ["Exhibit 1", "Exhibit 3"]]]);
  assert.deepEqual(DF.copiesOf(caseData(), "exhibit", 2).map(c => [c.label, c.reason, c.index]), [["Exhibit 1", "same text", 0]]);
  assert.deepEqual(DF.inProduction(caseData(), ["Exhibit 1", "Exhibit 2", "Exhibit 3"]), [{ reason: "same text", labels: ["Exhibit 1", "Exhibit 3"] }]);
});
