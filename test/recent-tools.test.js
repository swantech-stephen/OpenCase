// Recently used tools: newest first, no repeats, capped; ordering puts used tools first in their order
const test = require("node:test");
const assert = require("node:assert");
const RecentTools = require("../modules/recent-tools");

test("record puts the tool first, drops repeats (any case or spacing) and keeps at most MAX", () => {
  let list = [];
  list = RecentTools.record(list, "Security deposit");
  list = RecentTools.record(list, "Case board");
  list = RecentTools.record(list, "  security   DEPOSIT ");
  assert.deepStrictEqual(list, ["security DEPOSIT", "Case board"]);
  for (let i = 0; i < 20; i++) list = RecentTools.record(list, `Tool ${i}`);
  assert.strictEqual(list.length, RecentTools.MAX);
  assert.strictEqual(list[0], "Tool 19");
  assert.deepStrictEqual(RecentTools.record(list, ""), list);
});

test("clean ignores junk from storage", () => {
  assert.deepStrictEqual(RecentTools.clean(null), []);
  assert.deepStrictEqual(RecentTools.clean(["A", "", null, "a", "x".repeat(300), "B"]), ["A", "B"]);
});

test("order lists the recent items first, newest first, then the rest in their order", () => {
  const items = ["Map", "Damages", "Deadlines", "People"].map(label => ({ label }));
  const { recent, rest } = RecentTools.order(items, ["people", "Map", "Not a tool"]);
  assert.deepStrictEqual(recent.map(i => i.label), ["People", "Map"]);
  assert.deepStrictEqual(rest.map(i => i.label), ["Damages", "Deadlines"]);
  const byKey = RecentTools.order(["a", "b"], ["B"], x => x);
  assert.deepStrictEqual(byKey.recent, ["b"]);
});
