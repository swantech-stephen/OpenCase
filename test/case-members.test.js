const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/case-members");

test("roles: who can save and delete", () => {
  assert.ok(M.isRole("contributor") && !M.isRole("owner") && !M.isRole("admin"));
  assert.deepStrictEqual(["owner", "editor", "contributor", "viewer"].map(M.canSave), [true, true, true, false]);
  assert.deepStrictEqual(["owner", "editor", "contributor", "viewer"].map(M.canDelete), [true, true, false, false]);
});

test("summarizes what a save changed and finds removals", () => {
  const before = { documents: [1], timeline: [1, 2], counts: [1, 2], caseInfo: {} };
  const after = { documents: [1, 2, 3], timeline: [1, 2, 3], counts: [1], people: [1] };
  assert.strictEqual(M.summarize(before, after), "added 2 documents, 1 chronology fact, 1 person; removed 1 claim");
  assert.deepStrictEqual(M.removals(before, after), ["1 claim"]);
  assert.strictEqual(M.summarize(before, { ...before }), "edits");
  assert.deepStrictEqual(M.removals(null, after), []);
});
