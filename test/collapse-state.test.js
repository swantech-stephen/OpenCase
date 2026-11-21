// Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../modules/collapse-state");

const fakeStorage = (initial = {}) => {
  const data = { ...initial };
  return { getItem: k => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; }, data };
};

test("the storage key is per case", () => {
  const a = C.storageKey({ caseInfo: { caseNumber: "24-CV-1" } });
  const b = C.storageKey({ caseInfo: { plaintiff: "Ann", defendant: "Bob" } });
  assert.notEqual(a, b);
  assert.equal(a, C.storageKey({ caseInfo: { caseNumber: " 24-cv-1 " } }));
  assert.equal(C.storageKey({}), C.PREFIX + "default");
});

test("untouched sections use their default, saved ones win", () => {
  assert.equal(C.isOpen({}, "x"), true);
  assert.equal(C.isOpen({}, "x", false), false);
  assert.equal(C.isOpen({ x: false }, "x", true), false);
  assert.equal(C.isOpen({ x: true }, "x", false), true);
});

test("state survives a save and load round trip", () => {
  const s = fakeStorage();
  C.save(s, "k", { "exhibit:1": false, "action:a": true });
  assert.deepEqual(C.load(s, "k"), { "exhibit:1": false, "action:a": true });
});

test("bad or missing stored data loads as empty", () => {
  assert.deepEqual(C.load(fakeStorage(), "k"), {});
  assert.deepEqual(C.load(fakeStorage({ k: "{nope" }), "k"), {});
  assert.deepEqual(C.load(fakeStorage({ k: "[1]" }), "k"), {});
  assert.deepEqual(C.load(fakeStorage({ k: '{"a":1,"b":false}' }), "k"), { b: false });
  assert.doesNotThrow(() => C.save({ setItem() { throw new Error("full"); } }, "k", {}));
});
