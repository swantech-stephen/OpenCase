// Doc edges (#1248): finding a paper in a camera frame, deciding when to snap, flattening it.
const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/doc-edges");

// a dark frame with a bright four-cornered paper (corners in pixels, clockwise from top left)
function frame(w, h, corners, { bg = 40, paper = 220, noise = 0 } = {}) {
  const g = new Uint8Array(w * h);
  const inside = (x, y) => {
    for (let i = 0; i < 4; i++) { const a = corners[i], b = corners[(i + 1) % 4]; if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false; }
    return true;
  };
  let seed = 7;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const n = noise ? ((seed % (2 * noise + 1)) - noise) : 0;
    g[y * w + x] = Math.max(0, Math.min(255, (inside(x + 0.5, y + 0.5) ? paper : bg) + n));
  }
  return g;
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

test("finds a tilted paper's four corners", () => {
  const w = 160, h = 120, c = [[40, 20], [125, 30], [115, 105], [30, 95]];
  const r = D.detect(frame(w, h, c, { noise: 12 }), w, h);
  assert.ok(r, "found");
  r.corners.forEach((p, i) => {
    assert.ok(near(p[0] * w, c[i][0], 3) && near(p[1] * h, c[i][1], 3), `corner ${i}: ${p[0] * w},${p[1] * h} vs ${c[i]}`);
  });
  assert.ok(r.area > 0.3 && r.area < 0.6);
});

test("a keystoned page (photographed at an angle) still comes back in order", () => {
  const w = 160, h = 120, c = [[55, 15], [105, 15], [140, 110], [20, 110]];
  const r = D.detect(frame(w, h, c), w, h);
  assert.ok(r);
  r.corners.forEach((p, i) => assert.ok(near(p[0] * w, c[i][0], 3) && near(p[1] * h, c[i][1], 3), `corner ${i}`));
});

test("nothing found: empty table, tiny scrap, low contrast, page cut off by the frame", () => {
  const w = 160, h = 120;
  assert.equal(D.detect(new Uint8Array(w * h).fill(60), w, h), null);
  assert.equal(D.detect(frame(w, h, [[70, 50], [85, 50], [85, 62], [70, 62]]), w, h), null);
  assert.equal(D.detect(frame(w, h, [[40, 20], [120, 20], [120, 100], [40, 100]], { bg: 120, paper: 135 }), w, h), null);
  assert.equal(D.detect(frame(w, h, [[-30, -20], [100, -20], [100, 80], [-30, 80]]), w, h), null);
  assert.equal(D.detect(null, 0, 0), null);
});

test("tracker: waits for stillness, snaps once, waits for the next paper", () => {
  const t = D.tracker({ holdMs: 700 });
  const a = { corners: [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]] };
  const jiggle = { corners: a.corners.map(([x, y]) => [x + 0.05, y]) };
  assert.equal(t.step(null, 0).snap, false);
  assert.equal(t.step(a, 100).state, "holding");
  assert.equal(t.step(jiggle, 400).snap, false);   // moved: the hold starts again
  assert.equal(t.step(jiggle, 900).snap, false);
  const s = t.step(jiggle, 1150);
  assert.equal(s.snap, true);
  assert.match(s.hint, /next one/);
  // the same paper still there: no second snap
  for (let ms = 1200; ms < 4000; ms += 100) assert.equal(t.step(jiggle, ms).snap, false);
  // taken away for a moment, then the next paper
  t.step(null, 4000); t.step(null, 4600);
  assert.equal(t.state, "searching");
  t.step(a, 4700);
  assert.equal(t.step(a, 5500).snap, true);
});

test("tracker: a different paper slid into the same spot (moved a lot) counts as the next one", () => {
  const t = D.tracker({ holdMs: 100 });
  const a = { corners: [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]] };
  const b = { corners: [[0.4, 0.1], [0.9, 0.15], [0.85, 0.9], [0.35, 0.85]] };
  t.step(a, 0); assert.equal(t.step(a, 200).snap, true);
  t.step(b, 300); // moved far: searching again
  t.step(b, 350);
  assert.equal(t.step(b, 500).snap, true);
  t.took(b); assert.equal(t.state, "taken");
  t.reset(); assert.equal(t.state, "searching");
});

test("warp: a tilted square comes back flat with its contents in place", () => {
  const w = 200, h = 160;
  const rgba = new Uint8ClampedArray(w * h * 4);
  const c = [[50, 30], [150, 40], [140, 140], [40, 130]];
  // paint the paper white with a black mark near its top-left corner
  const g = frame(w, h, c);
  for (let i = 0; i < w * h; i++) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = g[i]; rgba[i * 4 + 3] = 255; }
  for (let y = 38; y < 46; y++) for (let x = 56; x < 64; x++) { const i = (y * w + x) * 4; rgba[i] = rgba[i + 1] = rgba[i + 2] = 0; }
  const size = D.size(c, 1000);
  assert.ok(size.w > 95 && size.w < 110 && size.h > 95 && size.h < 110);
  const out = D.warp(rgba, w, h, c, 100, 100);
  const at = (x, y) => out[(y * 100 + x) * 4];
  assert.ok(at(50, 50) > 200, "middle is paper");
  assert.ok(at(9, 9) < 60, "the mark is near the top left");
  assert.ok(at(90, 90) > 200);
  assert.equal(D.warp(rgba, w, h, [[0, 0], [0, 0], [0, 0], [0, 0]], 10, 10), null);
});

test("gray and otsu", () => {
  const g = D.gray(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]), 2, 1);
  assert.ok(g[0] >= 254 && g[1] === 0);
  const t = D.otsu(new Uint8Array([10, 12, 11, 200, 210, 205]));
  assert.ok(t >= 12 && t < 200);
});
