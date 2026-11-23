// Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const { createCoalescer } = require("../modules/render-scheduler");

function manual() {
  const queue = [];
  return { defer: (fn) => queue.push(fn), flush() { while (queue.length) queue.shift()(); } };
}

test("the first call renders immediately", () => {
  const d = manual(); let n = 0;
  createCoalescer(() => n++, d.defer).request();
  assert.equal(n, 1);
});

test("a burst of calls costs one immediate and one trailing render", () => {
  const d = manual(); let n = 0;
  const c = createCoalescer(() => n++, d.defer);
  for (let i = 0; i < 5; i++) c.request();
  assert.equal(n, 1);
  assert.equal(c.pending(), true);
  d.flush();
  assert.equal(n, 2);
  assert.equal(c.pending(), false);
});

test("a single call never renders twice", () => {
  const d = manual(); let n = 0;
  const c = createCoalescer(() => n++, d.defer);
  c.request(); d.flush();
  assert.equal(n, 1);
});

test("a later burst renders immediately again", () => {
  const d = manual(); let n = 0;
  const c = createCoalescer(() => n++, d.defer);
  c.request(); d.flush();
  c.request();
  assert.equal(n, 2);
});

test("now() renders synchronously and cancels the trailing render", () => {
  const d = manual(); let n = 0;
  const c = createCoalescer(() => n++, d.defer);
  c.request(); c.request();
  c.now();
  assert.equal(n, 2);
  d.flush();
  assert.equal(n, 2);
});

test("a request made while rendering is queued, not recursed into", () => {
  const d = manual(); let n = 0; let c;
  c = createCoalescer(() => { n++; if (n === 1) c.request(); }, d.defer);
  c.request();
  assert.equal(n, 1);
  d.flush();
  assert.equal(n, 2);
});

test("default defer is a microtask", async () => {
  let n = 0;
  const c = createCoalescer(() => n++);
  c.request(); c.request(); c.request();
  assert.equal(n, 1);
  await Promise.resolve(); await Promise.resolve();
  assert.equal(n, 2);
});
