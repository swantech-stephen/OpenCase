// Move-in / move-out walkthrough (#1174): rooms from the phone join one walkthrough by its key; the comparison and drafts.
const test = require("node:test");
const assert = require("node:assert");
const W = require("../modules/walkthrough");
const CA = require("../modules/companion-apps");

test("rooms from the phone join one walkthrough; a room sent again replaces it but keeps its photos", () => {
  const c = {};
  assert.match(W.addRoom(c, { key: "k1", room: "Kitchen", items: [{ name: "Walls", status: "ok" }] }).error, /move-in or a move-out/);
  const a = W.addRoom(c, { key: "k1", kind: "move-in", on: "2025-06-01", address: "12 Oak St", room: "Kitchen", source: "phone", loggedAt: "2025-06-01T10:00:00",
    items: [{ name: "Walls", status: "ok", photos: ["u1"] }, { name: "Sink", status: "bogus" }] });
  assert.strictEqual(a.walk.id, "W1");
  assert.deepStrictEqual(a.room.items.map(x => [x.name, x.status]), [["Walls", "ok"], ["Sink", ""]]);
  W.addRoom(c, { key: "k1", kind: "move-in", on: "2025-06-01", room: "Bathroom", items: [{ name: "Toilet", status: "ok" }] });
  const again = W.addRoom(c, { key: "k1", room: "kitchen", items: [{ name: "Walls", status: "dirty" }] });
  assert.strictEqual(W.list(c).length, 1);
  assert.deepStrictEqual(again.room.items[0], { name: "Walls", status: "dirty", note: "", photos: ["u1"] });
  assert.deepStrictEqual(W.counts(W.find(c, "W1")), { rooms: 2, items: 2, checked: 2, problems: 1, photos: 1 });
  assert.match(W.addRoom(c, { key: "k1", room: "Garage", items: [] }).error, /at least one item/);
  assert.match(W.addRoom(c, { walk: "W9", room: "Garage", items: [{ name: "Door" }] }).error, /No walkthrough W9/);
});

test("by hand, the comparison, and the drafts", () => {
  const c = {};
  const mi = W.start(c, { kind: "move-in", on: "2025-06-01", address: "12 Oak St" }).walk;
  assert.match(W.start(c, { kind: "inspection", on: "2025-06-01" }).error, /move-in or a move-out/);
  W.setItem(c, mi.id, "Kitchen", "Walls", { status: "ok" });
  W.setItem(c, mi.id, "Kitchen", "Stove and oven", { status: "dirty", note: "grease" });
  assert.match(W.setItem(c, mi.id, "Kitchen", "Walls", { status: "wrecked" }).error, /Status is one of/);
  const mo = W.start(c, { kind: "move-out", on: "2026-05-31", address: "12 Oak St" }).walk;
  W.addRoom(c, { walk: mo.id, room: "Kitchen", items: [{ name: "Walls", status: "damaged", note: "Hole by the door", photos: ["u9"] }, { name: "Stove and oven", status: "ok" }, { name: "Counters", status: "damaged" }] });
  const p = W.pair(c);
  assert.deepStrictEqual([p.moveIn.id, p.moveOut.id], ["W1", "W2"]);
  const rows = W.compare(p.moveIn, p.moveOut);
  assert.deepStrictEqual(rows.filter(r => r.changed).map(r => r.item), ["Walls", "Counters"]);
  const html = W.compareHtml(p.moveIn, p.moveOut, { exhibitName: u => (u === "u9" ? "Exhibit 4" : "") });
  assert.match(html, /problem at move-out that wasn't noted at move-in \(2\)/);
  assert.match(html, /Damaged: Hole by the door \(Exhibit 4\)/);
  const rep = W.reportHtml(W.find(c, "W2"), { name: "Jane Roe" });
  assert.match(rep, /MOVE-OUT CONDITION REPORT/);
  assert.match(rep, /1 room, 3 items checked, 2 noted as not OK, 1 photo\./);
  assert.match(rep, /<p>Jane Roe<\/p>/);
  assert.ok(W.remove(c, "W1"));
  assert.strictEqual(W.pair(c).moveIn, null);
});

test("the phone app: its meta, the inbox line, and its script", () => {
  assert.ok(CA.find("walkthrough") && CA.scripts().includes("companion-walkthrough.js"));
  assert.deepStrictEqual(CA.WALK.itemsFor("Bedroom 2"), CA.WALK.ROOMS.Bedroom);
  assert.deepStrictEqual(CA.WALK.itemsFor("Laundry"), CA.WALK.COMMON);
  const items = [{ name: "Walls", status: "damaged", photos: [0, 1] }, { name: "Floors", status: "ok" }, { name: "Sink", status: "", note: "drips" }];
  const out = CA.cleanItem("walkthrough", { kind: "room", title: "Move-out walkthrough: Kitchen", text: JSON.stringify(items), files: [1, 2],
    meta: { walkKey: "wabc", walkKind: "move-out", on: "2026-05-31", address: "12 Oak St", room: "Kitchen", other: "x" } });
  assert.deepStrictEqual(Object.keys(out.item.meta).sort(), ["address", "on", "room", "walkKey", "walkKind"]);
  assert.strictEqual(CA.roomLine(out.item), "Kitchen (move-out, 2026-05-31, 12 Oak St): 2 checked, 1 not OK (Walls damaged), 2 photos");
  assert.strictEqual(CA.roomLine({ meta: {}, text: "not json" }), "A room (walkthrough, no day): 0 checked, 0 not OK, 0 photos");
});
