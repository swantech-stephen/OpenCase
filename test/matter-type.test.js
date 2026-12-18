const test = require("node:test");
const assert = require("node:assert");
const MatterType = require("../modules/matter-type");

test("a case without a type is a lawsuit", () => {
  assert.strictEqual(MatterType.of({}), "lawsuit");
  assert.strictEqual(MatterType.of({ matterType: "nonsense" }), "lawsuit");
  assert.strictEqual(MatterType.isCourt({}), true);
  assert.strictEqual(MatterType.emptyTitle({}), "New case");
});

test("set changes the type, refuses unknown ids and stores nothing for a lawsuit", () => {
  const c = {};
  assert.strictEqual(MatterType.set(c, "farm"), true);
  assert.strictEqual(c.matterType, "farm");
  assert.strictEqual(MatterType.isCourt(c), false);
  assert.strictEqual(MatterType.emptyTitle(c), "Farm records");
  assert.strictEqual(MatterType.set(c, "farm"), false);
  assert.strictEqual(MatterType.set(c, "boat"), false);
  assert.strictEqual(MatterType.set(c, "lawsuit"), true);
  assert.ok(!("matterType" in c));
  assert.strictEqual(MatterType.set(c, "lawsuit"), false);
});

test("records matters drop the court tabs and tell the agent", () => {
  const c = { matterType: "business" };
  assert.strictEqual(MatterType.tabAllowed(c, "discovery"), false);
  assert.strictEqual(MatterType.tabAllowed(c, "chronology"), true);
  assert.strictEqual(MatterType.tabAllowed({}, "discovery"), true);
  assert.match(MatterType.contextLine(c), /Business records \(not a lawsuit\)/);
  assert.strictEqual(MatterType.contextLine({}), "Matter type: Lawsuit");
});
