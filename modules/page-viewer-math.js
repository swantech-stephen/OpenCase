// Pure zoom / pan / rotate maths for the page viewer (no DOM).
//
// Terms: "zoom" is relative to the fit scale (1 = the whole page fits the window), "scale" is the real
// CSS scale applied to the image (fit * zoom). Pan offsets (x, y) are screen pixels from the window centre.
//
// Dual-format: require()d in tests, imported as a module in the browser (sets window.PageViewerMath).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PageViewerMath = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 8;
  const ZOOM_STEP = 1.25;

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

  // Rotation is stored as an ever-growing total of degrees so a spin never runs backwards
  function isSideways(rotation) {
    return Math.abs(Math.round(rotation / 90)) % 2 === 1;
  }

  function rotatedSize(width, height, rotation) {
    return isSideways(rotation) ? { w: height, h: width } : { w: width, h: height };
  }

  // The scale at which the whole (rotated) image fits inside the window
  function fitScale(stageW, stageH, imgW, imgH, rotation) {
    const size = rotatedSize(imgW, imgH, rotation);
    if (!(size.w > 0 && size.h > 0 && stageW > 0 && stageH > 0)) return 1;
    return Math.min(stageW / size.w, stageH / size.h);
  }

  function clampZoom(zoom) {
    return clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  }

  // Next zoom level for a zoom-in (+1) or zoom-out (-1) button press
  function stepZoom(zoom, direction) {
    return clampZoom(direction > 0 ? zoom * ZOOM_STEP : zoom / ZOOM_STEP);
  }

  // How far the image can be dragged on each axis before its edge would leave the window
  function maxPan({ stageW, stageH, imgW, imgH, rotation, scale }) {
    const size = rotatedSize(imgW, imgH, rotation);
    return {
      x: Math.max(0, (size.w * scale - stageW) / 2),
      y: Math.max(0, (size.h * scale - stageH) / 2)
    };
  }

  function clampPan(x, y, geometry) {
    const max = maxPan(geometry);
    return { x: clamp(x, 0 - max.x, max.x), y: clamp(y, 0 - max.y, max.y) };
  }

  // New pan offset after changing zoom while keeping the point under (px, py) in place
  function zoomAround(state, newZoom, px, py) {
    const ratio = state.zoom > 0 ? newZoom / state.zoom : 1;
    return { x: px - (px - state.x) * ratio, y: py - (py - state.y) * ratio };
  }

  // Screen point (pixels from the window centre) -> page coordinates (0-1 across the unrotated image).
  // The image is drawn as: translate(pan) rotate(rotation) scale(scale) about the window centre.
  function pointToPage(px, py, pan, { imgW, imgH, rotation, scale }) {
    const a = 0 - (rotation * Math.PI) / 180;
    const dx = px - pan.x;
    const dy = py - pan.y;
    const rx = dx * Math.cos(a) - dy * Math.sin(a);
    const ry = dx * Math.sin(a) + dy * Math.cos(a);
    return { x: rx / scale / imgW + 0.5, y: ry / scale / imgH + 0.5 };
  }

  // Page coordinates -> screen point (pixels from the window centre); the inverse of pointToPage
  function pageToPoint(nx, ny, pan, { imgW, imgH, rotation, scale }) {
    const a = (rotation * Math.PI) / 180;
    const ix = (nx - 0.5) * imgW * scale;
    const iy = (ny - 0.5) * imgH * scale;
    return { x: pan.x + ix * Math.cos(a) - iy * Math.sin(a), y: pan.y + ix * Math.sin(a) + iy * Math.cos(a) };
  }

  return { MIN_ZOOM, MAX_ZOOM, ZOOM_STEP, isSideways, rotatedSize, fitScale, clampZoom, stepZoom, maxPan, clampPan, zoomAround, pointToPage, pageToPoint };
});
