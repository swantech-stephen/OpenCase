// Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../modules/scroll-top-math");

test("button shows only after scrolling past the threshold", () => {
  assert.equal(M.shouldShowScrollTop(0), false);
  assert.equal(M.shouldShowScrollTop(M.SHOW_AFTER_PX), false);
  assert.equal(M.shouldShowScrollTop(M.SHOW_AFTER_PX + 1), true);
  assert.equal(M.shouldShowScrollTop(50, 10), true);
});

test("reduced motion disables smooth scrolling", () => {
  assert.equal(M.scrollTopBehavior(true), "auto");
  assert.equal(M.scrollTopBehavior(false), "smooth");
});
