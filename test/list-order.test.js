// Run with: npm test
// The order the chronology and discovery lists are shown in. Display only: the stored list never changes.
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../modules/list-order");

test("newest added first is the default and reverses the stored order; oldest keeps it", () => {
  assert.equal(L.valid("timeline", undefined), "newest");
  assert.equal(L.valid("interrogatories", "date-asc"), "newest"); // discovery has no date order
  assert.deepEqual(L.sort([0, 2, 3], "newest"), [3, 2, 0]);
  assert.deepEqual(L.sort([0, 2, 3], "oldest"), [0, 2, 3]);
  assert.equal(L.manual("newest") && L.manual("oldest") && !L.manual("date-asc"), true);
});

test("by date reads common date formats, puts undated items last and keeps ties in stored order", () => {
  const dates = ["March 8, 2026", "", "2026-03-06", "3/14/2026", "March 6th, 2026"];
  assert.deepEqual(L.sort([0, 1, 2, 3, 4], "date-asc", i => dates[i]), [2, 4, 0, 3, 1]);
  assert.deepEqual(L.sort([0, 1, 2, 3, 4], "date-desc", i => dates[i]), [3, 0, 2, 4, 1]);
});

test("by number sorts discovery by the number each item goes by", () => {
  const numbers = [3, 1, 2];
  assert.deepEqual(L.sort([0, 1, 2], "number-asc", i => numbers[i]), [1, 2, 0]);
  assert.deepEqual(L.sort([0, 1, 2], "number-desc", i => numbers[i]), [0, 2, 1]);
});
