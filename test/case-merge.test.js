// Three-way merge of two copies of a case (issue #201)
const test = require("node:test");
const assert = require("node:assert");
const { merge, conflictAreas } = require("../modules/case-merge");

const base = {
  caseInfo: { title: "Smith v. Jones", court: "Fulton" },
  timeline: [{ date: "2024-01-01", event: "Lease signed" }, { date: "2024-02-01", event: "Rent late" }],
  exhibits: [{ id: "a", name: "Lease", tags: [] }, { id: "b", name: "Notice", tags: [] }],
};
const copy = v => JSON.parse(JSON.stringify(v));

test("changes that don't overlap are both kept", () => {
  const mine = copy(base), theirs = copy(base);
  mine.timeline.push({ date: "2024-03-01", event: "Eviction filed" });
  mine.exhibits[0].name = "Lease (signed)";
  theirs.exhibits.push({ id: "c", name: "Photos", tags: [] });
  theirs.exhibits[1].tags = ["privileged"];
  theirs.caseInfo.court = "DeKalb";
  const { merged, conflicts } = merge(base, mine, theirs);
  assert.deepStrictEqual(conflicts, []);
  assert.strictEqual(merged.timeline.length, 3);
  assert.deepStrictEqual(merged.exhibits.map(e => e.id), ["a", "b", "c"]);
  assert.strictEqual(merged.exhibits[0].name, "Lease (signed)");
  assert.deepStrictEqual(merged.exhibits[1].tags, ["privileged"]);
  assert.strictEqual(merged.caseInfo.court, "DeKalb");
});

test("deletions hold when the other side left the item alone", () => {
  const mine = copy(base), theirs = copy(base);
  mine.timeline.splice(1, 1);
  theirs.exhibits.splice(0, 1);
  const { merged, conflicts } = merge(base, mine, theirs);
  assert.deepStrictEqual(conflicts, []);
  assert.strictEqual(merged.timeline.length, 1);
  assert.deepStrictEqual(merged.exhibits.map(e => e.id), ["b"]);
});

test("the same field changed by both keeps yours and reports it", () => {
  const mine = copy(base), theirs = copy(base);
  mine.caseInfo.title = "Smith v. Jones LLC";
  theirs.caseInfo.title = "Smith v. Jones, Inc.";
  const { merged, conflicts } = merge(base, mine, theirs);
  assert.strictEqual(merged.caseInfo.title, "Smith v. Jones LLC");
  assert.deepStrictEqual(conflictAreas(conflicts), ["caseInfo"]);
});

test("an item one side changed and the other deleted is kept", () => {
  const mine = copy(base), theirs = copy(base);
  mine.exhibits[1].name = "Notice to quit";
  theirs.exhibits.splice(1, 1);
  const out = merge(base, mine, theirs);
  assert.deepStrictEqual(out.merged.exhibits.map(e => e.name), ["Lease", "Notice to quit"]);
  assert.deepStrictEqual(conflictAreas(out.conflicts), ["exhibits"]);
  const back = merge(base, theirs, mine);
  assert.deepStrictEqual(back.merged.exhibits.map(e => e.name), ["Lease", "Notice to quit"]);
});

test("their additions keep their place in the list", () => {
  const mine = copy(base), theirs = copy(base);
  theirs.exhibits.splice(1, 0, { id: "x", name: "Inserted" });
  mine.exhibits.push({ id: "y", name: "Mine" });
  const { merged } = merge(base, mine, theirs);
  assert.deepStrictEqual(merged.exhibits.map(e => e.id), ["a", "x", "b", "y"]);
});
