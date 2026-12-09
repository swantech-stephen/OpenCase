const test = require("node:test");
const assert = require("node:assert/strict");
const V = require("../modules/cloud-versions");

test("keeps the newest saves and the newest of each day for the last 30 days", () => {
  const now = Date.parse("2026-07-31T12:00:00Z");
  const rows = [
    { id: 1, savedAt: "2026-05-01 09:00:00" },   // too old, not among the newest
    { id: 2, savedAt: "2026-07-10 09:00:00" },
    { id: 3, savedAt: "2026-07-10 17:00:00" },   // newest of Jul 10
    { id: 4, savedAt: "2026-07-31 08:00:00" },
    { id: 5, savedAt: "2026-07-31 10:00:00" },
    { id: 6, savedAt: "2026-07-31 11:00:00" }
  ];
  assert.deepEqual([...V.toKeep(rows, { keep: 2, now })].sort(), [3, 5, 6]);
  assert.deepEqual([...V.toKeep(rows, { keep: 10, now })].sort(), [1, 2, 3, 4, 5, 6]);
  assert.equal(V.timeOf("2026-07-31 08:00:00"), Date.parse("2026-07-31T08:00:00Z"));
});
