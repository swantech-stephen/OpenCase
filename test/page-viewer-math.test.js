// Run with: npm test
// Page viewer: the zoom / pan / rotate maths.
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../modules/page-viewer-math");

test("fitScale fits the whole page inside the window", () => {
  assert.equal(M.fitScale(1000, 800, 500, 1000, 0), 0.8);
  assert.equal(M.fitScale(1000, 800, 2000, 400, 0), 0.5);
  assert.equal(M.fitScale(400, 400, 100, 100, 0), 4);
});

test("fitScale swaps the page's sides when it is rotated sideways", () => {
  assert.equal(M.fitScale(1000, 800, 500, 1000, 90), 1);
  assert.equal(M.fitScale(1000, 800, 500, 1000, 180), 0.8);
  assert.equal(M.fitScale(1000, 800, 500, 1000, 270), M.fitScale(1000, 800, 500, 1000, 90));
  assert.equal(M.fitScale(1000, 800, 500, 1000, 450), M.fitScale(1000, 800, 500, 1000, 90));
  assert.equal(M.fitScale(1000, 800, 500, 1000, -90), M.fitScale(1000, 800, 500, 1000, 90));
});

test("fitScale falls back to 1 for empty sizes", () => {
  assert.equal(M.fitScale(0, 800, 500, 500, 0), 1);
  assert.equal(M.fitScale(800, 800, 0, 500, 0), 1);
});

test("zoom steps stay within the limits", () => {
  assert.equal(M.stepZoom(1, 1), M.ZOOM_STEP);
  assert.equal(M.stepZoom(1, -1), 1 / M.ZOOM_STEP);
  assert.equal(M.stepZoom(M.MAX_ZOOM, 1), M.MAX_ZOOM);
  assert.equal(M.stepZoom(M.MIN_ZOOM, -1), M.MIN_ZOOM);
  assert.equal(M.clampZoom(100), M.MAX_ZOOM);
  assert.equal(M.clampZoom(0), M.MIN_ZOOM);
});

test("the page can only be dragged once it is bigger than the window", () => {
  const geometry = { stageW: 1000, stageH: 800, imgW: 500, imgH: 1000, rotation: 0, scale: 0.8 };
  assert.deepEqual(M.maxPan(geometry), { x: 0, y: 0 });
  assert.deepEqual(M.clampPan(50, -50, geometry), { x: 0, y: 0 });
  const zoomed = { ...geometry, scale: 2 };
  assert.deepEqual(M.maxPan(zoomed), { x: 0, y: 600 });
  assert.deepEqual(M.clampPan(500, 900, zoomed), { x: 0, y: 600 });
  assert.deepEqual(M.clampPan(0, -900, zoomed), { x: 0, y: -600 });
});

test("rotating swaps which axis can be dragged", () => {
  const geometry = { stageW: 1000, stageH: 800, imgW: 500, imgH: 1000, rotation: 90, scale: 2 };
  assert.deepEqual(M.maxPan(geometry), { x: 500, y: 100 });
  assert.deepEqual(M.maxPan({ ...geometry, rotation: 0 }), { x: 0, y: 600 });
});

test("zooming around a point keeps that point still", () => {
  const state = { zoom: 1, x: 0, y: 0 };
  const moved = M.zoomAround(state, 2, 100, 50);
  assert.deepEqual(moved, { x: -100, y: -50 });
  // Zooming around the centre leaves the offset alone
  assert.deepEqual(M.zoomAround({ zoom: 2, x: 30, y: -20 }, 4, 0, 0), { x: 60, y: -40 });
});
