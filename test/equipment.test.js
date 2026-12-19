const test = require("node:test");
const assert = require("node:assert");
const Equipment = require("../modules/equipment");
const DeadlineRules = require("../modules/deadline-rules");

test("equipment: add, log service, next service from the last one", () => {
  const c = {};
  assert.deepStrictEqual(Equipment.add(c, {}), { error: "Give it a name." });
  const { item } = Equipment.add(c, { name: "Tractor", kind: "machinery", make: "Kubota", model: "M7", serial: "K123", bought: "2025-01-31", price: "$48,500", from: "Dealer Co", warrantyEnds: "2027-01-31", serviceEvery: 6 });
  assert.strictEqual(item.price, 4850000);
  assert.strictEqual(Equipment.nextService(item), "2025-07-31");
  assert.ok(Equipment.logEntry(c, item.id, { date: "2025-08-10", what: "service", text: "Oil and filters", cost: "210", hours: "250" }).entry);
  Equipment.logEntry(c, item.id, { date: "2025-09-01", what: "inspection", text: "ok" });
  assert.strictEqual(Equipment.lastService(item), "2025-08-10");
  assert.strictEqual(Equipment.nextService(item), "2026-02-10");
  assert.strictEqual(Equipment.upkeep(item), 21000);
  assert.deepStrictEqual(Equipment.logEntry(c, item.id, { what: "note" }), { error: "Say what happened." });
  assert.ok(Equipment.update(c, item.id, { gone: "2026-03-01" }).item.gone);
  assert.match(Equipment.summary(c), /Tractor \(serial K123\).*gone since 2026-03-01/);
});

test("equipment: warranty and service show in the deadline list; gone things don't", () => {
  const c = { matterType: "farm" };
  const a = Equipment.add(c, { name: "Mower", warrantyEnds: "2026-12-01", serviceEvery: 12, bought: "2026-01-15" }).item;
  Equipment.add(c, { name: "Old truck", warrantyEnds: "2026-12-01" });
  Equipment.update(c, Equipment.list(c).find(r => r.name === "Old truck").id, { gone: "2026-01-01" });
  const titles = DeadlineRules.list(c, { now: "2026-06-01" }).map(d => `${d.title} ${d.due}`);
  assert.ok(titles.includes("Warranty ends: Mower 2026-12-01"));
  assert.ok(titles.includes("Service due: Mower 2027-01-15"));
  assert.ok(!titles.some(t => t.includes("Old truck")));
  assert.ok(Equipment.removeEntry(c, a.id, "nope") === false);
});

test("equipment: inventory CSV", () => {
  const c = {};
  const { item } = Equipment.add(c, { name: "Welder, 220V", kind: "tool", price: 899.99, bought: "2024-05-01" });
  Equipment.logEntry(c, item.id, { date: "2025-01-01", what: "repair", text: "cord", cost: 40 });
  const rows = Equipment.csv(c).trim().split("\n");
  assert.strictEqual(rows[0].split(",")[0], "Name");
  assert.strictEqual(rows[1], '"Welder, 220V",Tool or device,,,,2024-05-01,899.99,,,2025-01-01,,40.00,,');
});
