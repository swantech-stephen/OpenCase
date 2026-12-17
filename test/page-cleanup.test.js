const test = require("node:test");
const assert = require("node:assert");
const PageCleanup = require("../modules/page-cleanup");

// A white page with dark text lines, drawn tilted by `deg` (positive: lines run down to the right)
function page(w, h, { deg = 0, bg = 255, ink = 0, border = 0, borderShade = 40, vertical = false } = {}) {
  const g = new Uint8Array(w * h).fill(bg);
  const t = Math.tan(deg * Math.PI / 180);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    if (x < border || y < border || x >= w - border || y >= h - border) { g[y * w + x] = borderShade; continue; }
    const along = vertical ? x : y, across = vertical ? y : x;
    const line = along - across * t;
    // Lines 4 px thick every 14 px, inside a margin
    if (across > border + 10 && across < (vertical ? h : w) - border - 10 && line > border + 10 && ((line - border) % 14) < 4 && line < (vertical ? w : h) - border - 10) g[y * w + x] = ink;
  }
  return g;
}

test("finds the tilt of the text lines and leaves a straight page alone", () => {
  assert.equal(PageCleanup.skew(page(300, 300), 300, 300), 0);
  const tilted = PageCleanup.skew(page(300, 300, { deg: 3 }), 300, 300);
  assert.ok(Math.abs(tilted - 3) <= 0.5, `found ${tilted}`);
  const other = PageCleanup.skew(page(300, 300, { deg: -2 }), 300, 300);
  assert.ok(Math.abs(other + 2) <= 0.5, `found ${other}`);
  const p = PageCleanup.plan(page(300, 300, { deg: 0.2 }), 300, 300);
  assert.equal(p.deskew, 0, "a tiny tilt isn't worth a resample");
});

test("spots a sideways page, the scanner bed around the paper, and faint contrast", () => {
  assert.equal(PageCleanup.sideways(page(240, 300), 240, 300), false);
  assert.equal(PageCleanup.sideways(page(300, 240, { vertical: true }), 300, 240), true);
  assert.equal(PageCleanup.plan(page(300, 240, { vertical: true }), 300, 240).rotate, 90);

  const bed = page(300, 300, { border: 30 });
  const box = PageCleanup.paperBounds(bed, 300, 300);
  assert.deepEqual([box.x, box.y, box.w, box.h], [30, 30, 240, 240]);
  assert.equal(PageCleanup.paperBounds(page(300, 300), 300, 300), null);

  const faint = page(200, 200, { bg: 200, ink: 120 });
  const lv = PageCleanup.levels(faint);
  assert.ok(lv && lv.lo >= 110 && lv.hi <= 210, JSON.stringify(lv));
  const rgba = new Uint8ClampedArray([lv.lo, lv.lo, lv.lo, 255, lv.hi, lv.hi, lv.hi, 255]);
  PageCleanup.applyLevels(rgba, lv);
  assert.deepEqual([...rgba], [0, 0, 0, 255, 255, 255, 255, 255]);
  assert.equal(PageCleanup.levels(page(200, 200)), null, "black on white needs nothing");

  const p = PageCleanup.plan(faint, 200, 200, { contrast: false, crop: false, deskew: false, rotate: 0 });
  assert.ok(PageCleanup.isEmpty(p));
  assert.deepEqual(PageCleanup.describe({ rotate: 270, deskew: -1.234, crop: {}, levels: {} }),
    ["Turned a quarter turn left", "Straightened 1.2°", "Cropped to the page", "Raised contrast"]);
});

test("turning grayscale keeps every pixel", () => {
  const g = Uint8Array.from([1, 2, 3, 4, 5, 6]); // 3 wide, 2 tall
  const r = PageCleanup.turn(g, 3, 2, 90);
  assert.deepEqual([r.w, r.h, ...r.g], [2, 3, 4, 1, 5, 2, 6, 3]);
  const back = PageCleanup.turn(r.g, r.w, r.h, 270);
  assert.deepEqual([...back.g], [...g]);
});

test("the cleaned copy waits as a suggestion; taking it keeps the original for undo", () => {
  const img = "data:image/png;base64," + "A".repeat(10);
  const cleaned = "data:image/jpeg;base64," + "B".repeat(10);
  const p = { imageBase64: img, rawText: "garb1ed", textSource: "ocr" };
  assert.equal(PageCleanup.suggest(p, { imageBase64: "nope" }), null);
  PageCleanup.suggest(p, { imageBase64: cleaned, text: "clean text\r\n", steps: ["Raised contrast"] });
  const { waiting } = PageCleanup.pages({}, [{ id: "Exhibit 1", pages: [p] }]);
  assert.equal(waiting.length, 1);
  assert.equal(waiting[0].label, "Exhibit 1");
  assert.ok(PageCleanup.accept(p));
  assert.equal(p.imageBase64, cleaned);
  assert.equal(p.rawText, "clean text");
  assert.equal(p.textSource, "cleanup");
  assert.equal(p.cleanupOriginal.imageBase64, img);
  assert.equal(PageCleanup.pages({}, [{ id: "E", pages: [p] }]).done.length, 1);
  assert.ok(PageCleanup.undo(p));
  assert.deepEqual(p, { imageBase64: img, rawText: "garb1ed", textSource: "ocr" });
  PageCleanup.suggest(p, { imageBase64: cleaned });
  assert.ok(PageCleanup.dismiss(p));
  assert.equal(p.cleanupSuggestion, undefined);
});

test("straightening a tilted page lines its text up again, and the crop then fits the paper", () => {
  const g = page(300, 300, { deg: 3 });
  const st = PageCleanup.straighten(g, 300, 300, 3, 255);
  assert.ok(st.w > 300 && st.h > 300);
  assert.ok(Math.abs(PageCleanup.skew(st.g, st.w, st.h)) <= 0.5);
  const p = PageCleanup.plan(page(300, 300, { deg: 3, border: 20 }), 300, 300);
  assert.ok(Math.abs(p.deskew - 3) <= 0.5, `deskew ${p.deskew}`);
  assert.ok(p.crop && p.crop.w < 1 && p.crop.h < 1);
});
