// Attaching originals to older exhibits (#116)
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../modules/original-match");

const H = "a".repeat(64);
const data = () => ({ documents: [
  { id: "Exhibit 1", tags: ["exhibit"], pages: [{ sourceFile: "lease.pdf (Pg 1)" }, { sourceFile: "lease.pdf (Pg 2)" }] },
  { id: "Exhibit 2", tags: ["exhibit"], pages: [{ sourceFile: "photo.jpg", original: { id: "o1" } }] },
  { id: "Exhibit 3", tags: ["exhibit"], pages: [{ sourceFile: "scan.png" }], metadata: [{ file: { name: "scan.png", sha256: H } }] }
] });

test("lists exhibits without an original, with their names, hashes and page counts", () => {
  assert.deepEqual(M.needing(data()).map(i => [i.label, i.names, i.hashes.length, i.pages]), [["Exhibit 1", ["lease.pdf"], 0, 2], ["Exhibit 3", ["scan.png"], 1, 1]]);
});

test("checks a file against an exhibit: hash, name and page count", () => {
  const [lease, scan] = M.needing(data());
  assert.deepEqual(M.check(lease, { name: "Lease.PDF", pageCount: 2 }), { fits: true, how: "name", problems: [] });
  assert.match(M.check(lease, { name: "lease.pdf", pageCount: 3 }).problems[0], /3 pages and the exhibit has 2/);
  assert.equal(M.check(scan, { name: "other.png", sha256: H }).how, "hash");
  assert.match(M.check(scan, { name: "scan.png", sha256: "b".repeat(64) }).problems[0], /SHA-256 differs/);
});

test("matches many files at once, by hash then by name, each exhibit once", () => {
  const rows = M.matchFiles(data(), [{ name: "renamed.png", sha256: H }, { name: "lease.pdf" }, { name: "lease.pdf" }, { name: "photo.jpg" }]);
  assert.deepEqual(rows.map(r => [r.label, r.how]), [["Exhibit 3", "hash"], ["Exhibit 1", "name"], ["", ""], ["", ""]]);
});
