const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/case-board-3d");

const card = (id, type, x, y) => ({ id, type, x, y });

test("depth by kind puts exhibits in front and claims at the back", () => {
  const cards = [card("a", "count", 0, 0), card("b", "element", 0, 0), card("c", "event", 0, 0), card("d", "exhibit", 0, 0)];
  const z = T.depths(cards, [], "kind");
  assert.ok(z.get("a") > z.get("b") && z.get("b") > z.get("c") && z.get("c") > z.get("d"));
});

test("depth by date orders dated cards and gives undated ones their neighbours' date", () => {
  const cards = [card("e1", "event", 0, 0), card("e2", "event", 0, 0), card("x", "exhibit", 0, 0), card("n", "note", 0, 0)];
  const dates = { e1: Date.parse("2024-01-01"), e2: Date.parse("2024-12-31") };
  const z = T.depths(cards, [{ from: "x", to: "e2" }], "date", { dateOf: c => (dates[c.id] != null ? dates[c.id] : NaN) });
  assert.ok(z.get("e1") > z.get("e2"), "the latest is in front");
  assert.strictEqual(z.get("x"), z.get("e2"));
  assert.ok(z.get("n") > z.get("e1"), "a card with no date at all sits at the back");
});

test("depth by connections puts hubs at the back", () => {
  const cards = ["h", "a", "b", "c"].map(id => card(id, "note", 0, 0));
  const links = ["a", "b", "c"].map(id => ({ from: "h", to: id }));
  const z = T.depths(cards, links, "links");
  assert.ok(z.get("h") > z.get("a"));
});

test("turning the board changes which lines cross, and the best angle finds fewer crossings", () => {
  // Two links that cross on the flat board but sit at different depths
  const cards = [card("a", "count", 0, 0), card("b", "count", 400, 400), card("c", "exhibit", 400, 0), card("d", "exhibit", 0, 400)];
  const links = [{ from: "a", to: "b" }, { from: "c", to: "d" }];
  const pts = T.points(cards, {}, T.depths(cards, links, "kind"));
  assert.strictEqual(T.crossings(T.projectAll(pts, { rotX: 0, rotY: 0 }), links), 1);
  const best = T.bestAngle(pts, links);
  assert.strictEqual(best.crossings, 0);
  assert.strictEqual(T.crossings(T.projectAll(pts, best), links), 0);
});

test("the camera keeps the centre still and shrinks what is further back", () => {
  const cam = T.camera({ rotX: 0, rotY: 0, center: { x: 100, y: 100, z: 0 } });
  const near = cam.project({ x: 200, y: 100, z: -300 }), far = cam.project({ x: 200, y: 100, z: 300 });
  assert.deepStrictEqual([cam.project({ x: 100, y: 100, z: 0 }).x, cam.project({ x: 100, y: 100, z: 0 }).y], [100, 100]);
  assert.ok(near.s > 1 && far.s < 1 && near.x > far.x);
});

test("spreading keeps every card and pulls connected cards closer than unconnected ones", () => {
  const cards = Array.from({ length: 8 }, (_, i) => card(`c${i}`, i % 2 ? "event" : "exhibit", (i * 37) % 200, (i * 53) % 200));
  const links = [{ from: "c0", to: "c1" }, { from: "c2", to: "c3" }, { from: "c4", to: "c5" }];
  const pts = T.points(cards, {}, T.depths(cards, links, "kind"));
  const { pos } = T.spreadOut(pts, links);
  assert.strictEqual(Object.keys(pos).length, 8);
  const d = (a, b) => Math.hypot(pos[a].x - pos[b].x, pos[a].y - pos[b].y);
  assert.ok(d("c0", "c1") < d("c0", "c6"));
});

test("settings are filled in place and kept in range", () => {
  const board = { three: { on: 1, axis: "nope", rotX: 300, rotY: 200 } };
  const ref = board.three;
  const t = T.settingsOf(board);
  assert.strictEqual(t, ref);
  assert.deepStrictEqual([t.on, t.axis, t.rotX, t.rotY], [true, "kind", 80, -160]);
});
