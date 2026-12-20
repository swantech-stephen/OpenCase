// Home inventory phone app (#1191): an item sent twice is one item, photos after the first are kept, the inbox line
// and the app's settings.
const test = require("node:test");
const assert = require("node:assert");
const H = require("../modules/home-inventory");
const CA = require("../modules/companion-apps");

test("an item from the phone, sent twice, is one item with all its photos", () => {
  const c = {};
  const a = H.addItem(c, { key: "i-abc123", room: "Kitchen", what: "Stand mixer", brand: "KitchenAid", boughtOn: "2023-05-01", price: "349.99", qty: "1", photos: ["u1", "u2"], source: "phone" });
  assert.strictEqual(a.item.id, "HI1");
  assert.deepStrictEqual([a.item.exhibitUid, a.item.photos, a.item.price, a.item.source, a.item.key], ["u1", ["u2"], 34999, "phone", "i-abc123"]);
  const again = H.addItem(c, { key: "i-abc123", what: "Stand mixer", photos: ["u2", "u3"] });
  assert.ok(again.duplicate);
  assert.strictEqual(H.read(c).items.length, 1);
  assert.deepStrictEqual(H.read(c).items[0].photos, ["u2", "u3"]);
  const b = H.addItem(c, { key: "bad key", room: "Attic", what: "Holiday lights", qty: 3 });
  assert.strictEqual(b.item.key, undefined);
  assert.strictEqual(b.item.photos, undefined);
  assert.ok(H.rooms(c).includes("Attic") && H.rooms(c).includes("Kitchen"));
  assert.match(H.addItem(c, { key: "i-zzz999", room: "Garage" }).error, /Say what the item is/);
});

test("inbox line and the app's settings", () => {
  assert.strictEqual(CA.inventoryLine({ meta: { room: "Garage", what: "Drill", brand: "DeWalt", model: "DCD771", serial: "X12", boughtOn: "2022-03-01", price: "99", qty: "2" } }),
    "Garage: 2 × Drill, DeWalt DCD771, serial X12, bought 2022-03-01, $99.00 each");
  assert.strictEqual(CA.inventoryLine({ meta: { what: "Couch" } }), "No room: Couch");
  assert.deepStrictEqual(CA.cleanConfig("inventory", { rooms: ["Kitchen", "", "Kitchen", 7, "Attic"], address: "1 Main St", extra: 1 }), { rooms: ["Kitchen", "7", "Attic"], address: "1 Main St" });
  const app = CA.find("inventory");
  assert.ok(app && app.config && CA.scripts().includes("companion-inventory.js"));
  const r = CA.cleanItem("inventory", { kind: "inventory", title: "Garage: Drill", meta: { key: "i-abc123", what: "Drill", price: "99", junk: "x" } });
  assert.deepStrictEqual(Object.keys(r.item.meta).sort(), ["key", "price", "what"]);
});
