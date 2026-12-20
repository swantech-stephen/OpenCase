// Full case backups (issue #177): which originals go in, the manifest, and re-linking after restore
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../modules/case-backup");

const caseWith = () => ({
  caseInfo: { caseNumber: "24-CV-001" },
  documents: [
    { pages: [{ original: { id: "a", name: "lease.pdf", type: "application/pdf" } }, { original: { id: "a", name: "lease.pdf" } }] },
    { pages: [{ original: { id: "b", name: "../photo:1.jpg" } }, { text: "no original" }] }
  ]
});

test("lists each original once and gives it a safe path", () => {
  const o = B.originalsOf(caseWith());
  assert.deepEqual(o.map(x => x.id), ["a", "b"]);
  assert.equal(B.pathOf(o[1]), "originals/b/.._photo_1.jpg");
});

test("the manifest records included files and marks missing ones", () => {
  const m = B.manifest(caseWith(), new Map([["a", { size: 10, sha256: "ff" }]]));
  assert.equal(m.format, B.FORMAT);
  assert.deepEqual(m.originals[0], { id: "a", name: "lease.pdf", type: "application/pdf", lastModified: null, size: 10, sha256: "ff", path: "originals/a/lease.pdf" });
  assert.deepEqual(m.originals[1], { id: "b", name: "../photo:1.jpg", missing: true });
  assert.equal(B.check(m), m);
  assert.throws(() => B.check({}), /isn't a SuperSuit backup/);
  assert.throws(() => B.check({ format: B.FORMAT, version: 99 }), /newer SuperSuit/);
});

test("remap points pages at the re-uploaded originals and drops unrestored links", () => {
  const c = caseWith();
  const n = B.remap(c, new Map([["a", { id: "a2", sha256: "ff" }], ["b", null]]));
  assert.equal(n, 3);
  assert.equal(c.documents[0].pages[0].original.id, "a2");
  assert.equal(c.documents[0].pages[0].original.name, "lease.pdf");
  assert.equal(c.documents[1].pages[0].original, undefined);
  assert.match(B.fileName(c, new Date("2026-12-10")), /^24-CV-001-backup-2026-12-10\.opencase\.zip$/);
});
