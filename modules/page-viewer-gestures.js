// Function Module: attachPageViewerGestures
/**
 * Mouse, touch and trackpad gestures for the page viewer's stage.
 * api: { isImage(), canPan(), panBy(dx, dy), zoomBy(factor, cx, cy), toggleZoom(cx, cy), setDragging(bool) }
 * where cx / cy are pixels from the stage centre.
 *   drag (or one finger) pans · ctrl/cmd + wheel and pinch zoom · wheel pans a zoomed page · double-click toggles zoom
 */
window.attachPageViewerGestures = function attachPageViewerGestures(stage, api) {
  const pointers = new Map();
  let pinchDistance = 0;

  const fromCentre = (clientX, clientY) => {
    const rect = stage.getBoundingClientRect();
    return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
  };
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const midpoint = () => {
    const [a, b] = [...pointers.values()];
    return fromCentre((a.x + b.x) / 2, (a.y + b.y) / 2);
  };

  stage.addEventListener("pointerdown", (e) => {
    if (!api.isImage() || api.ignorePointer?.() || (e.pointerType === "mouse" && e.button !== 0)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stage.setPointerCapture(e.pointerId);
    if (pointers.size === 2) pinchDistance = spread();
    api.setDragging(true);
  });

  stage.addEventListener("pointermove", (e) => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      api.panBy(dx, dy);
    } else if (pointers.size === 2) {
      const distance = spread();
      const centre = midpoint();
      if (pinchDistance > 0) api.zoomBy(distance / pinchDistance, centre.x, centre.y);
      pinchDistance = distance;
      api.panBy(dx / 2, dy / 2);
    }
  });

  const release = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    pinchDistance = pointers.size === 2 ? spread() : 0;
    if (pointers.size === 0) api.setDragging(false);
  };
  stage.addEventListener("pointerup", release);
  stage.addEventListener("pointercancel", release);

  // Not passive: ctrl+wheel (and a trackpad pinch, which browsers send as ctrl+wheel) must not zoom the whole page
  stage.addEventListener("wheel", (e) => {
    if (!api.isImage()) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const point = fromCentre(e.clientX, e.clientY);
      api.zoomBy(Math.exp(-e.deltaY * 0.01), point.x, point.y);
    } else if (api.canPan()) {
      e.preventDefault();
      api.panBy(-e.deltaX, -e.deltaY);
    }
  }, { passive: false });

  stage.addEventListener("dblclick", (e) => {
    if (!api.isImage() || api.ignorePointer?.()) return;
    const point = fromCentre(e.clientX, e.clientY);
    api.toggleZoom(point.x, point.y);
  });
}
