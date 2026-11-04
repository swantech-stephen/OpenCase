// Function Module: openPageViewer
/**
 * Full-size viewer for one page of an exhibit, the answer, a discovery document or a clerk document.
 * Previous / next page, zoom, pan, rotate, download the original, and close.
 * Zoom, pan and rotate are CSS transforms on the one <img>, so the image is decoded once per page.
 * @param {"exhibit"|"answer"|"discovery"|"clerk"} kind
 * @param {number} docIdx  index of the exhibit / discovery doc / clerk doc (ignored for the answer)
 * @param {number} pageIdx page to open on
 * @param {Element} [trigger] the control that opened it; focus goes back there on close
 */
window.openPageViewer = function openPageViewer(kind, docIdx, pageIdx, trigger) {
  const src = pageViewerSource(kind, docIdx);
  if (!src || !src.pages.length || document.querySelector("dialog.page-viewer")) return;

  const ZoomMath = PageViewerMath;
  const PAD = 16;       // gap between the fitted page and the window edge
  const PAN_KEY_STEP = 80;
  const { dialog, label, source, stage, readout, download, buttons } = buildPageViewerDialog();
  const view = { index: 0, zoom: 1, x: 0, y: 0, nat: null, dragging: false, rotation: {} };

  const buttonFor = (i) => document.querySelector(`[data-page-view="${kind}:${docIdx}:${i}"]`);
  const origin = trigger?.hasAttribute?.("data-page-thumb") ? (buttonFor(pageIdx) || trigger) : trigger;

  const rotation = () => view.rotation[view.index] || 0;
  const geometry = () => {
    const rot = rotation();
    const fit = ZoomMath.fitScale(stage.clientWidth - 2 * PAD, stage.clientHeight - 2 * PAD, view.nat.w, view.nat.h, rot);
    return { stageW: stage.clientWidth, stageH: stage.clientHeight, imgW: view.nat.w, imgH: view.nat.h, rotation: rot, scale: fit * view.zoom };
  };
  const setDisabled = (el, disabled) => el.setAttribute("aria-disabled", String(!!disabled));
  const isDisabled = (el) => el.getAttribute("aria-disabled") === "true";

  // Draws the current zoom / pan / rotation
  function apply(animate = false) {
    const img = stage.querySelector(".pv-img");
    if (!img || !view.nat) return;
    const g = geometry();
    const pan = ZoomMath.clampPan(view.x, view.y, g);
    view.x = pan.x;
    view.y = pan.y;
    img.classList.toggle("is-animated", animate && !view.dragging);
    img.style.transform = `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) rotate(${g.rotation}deg) scale(${g.scale})`;
    readout.textContent = `${Math.round(view.zoom * 100)}%`;
    stage.classList.toggle("is-pannable", canPan());
    setDisabled(buttons.zoomOut, view.zoom <= ZoomMath.MIN_ZOOM);
    setDisabled(buttons.zoomIn, view.zoom >= ZoomMath.MAX_ZOOM);
  }

  function canPan() {
    if (!view.nat) return false;
    const max = ZoomMath.maxPan(geometry());
    return max.x > 0 || max.y > 0;
  }

  function zoomTo(zoom, cx = 0, cy = 0, animate = false) {
    if (!view.nat) return;
    const next = ZoomMath.clampZoom(zoom);
    if (next === view.zoom) return;
    const moved = ZoomMath.zoomAround(view, next, cx, cy);
    view.zoom = next;
    view.x = moved.x;
    view.y = moved.y;
    apply(animate);
  }

  function fitToWindow() {
    view.zoom = 1;
    view.x = 0;
    view.y = 0;
    apply(true);
  }

  function rotate() {
    if (!view.nat) return;
    view.rotation[view.index] = rotation() + 90;
    view.x = 0;
    view.y = 0;
    apply(true);
  }

  function setImageControls(enabled) {
    [buttons.zoomOut, buttons.zoomIn, buttons.fit, buttons.rotate].forEach(btn => setDisabled(btn, !enabled));
    readout.textContent = enabled ? "100%" : "";
  }

  function show(index) {
    view.index = Math.max(0, Math.min(src.pages.length - 1, index));
    view.zoom = 1;
    view.x = 0;
    view.y = 0;
    view.nat = null;
    const page = src.pages[view.index];
    const pageName = `${src.title}, Pg ${view.index + 1} of ${src.pages.length}`;

    label.textContent = pageName;
    source.textContent = page.sourceFile || "";
    source.hidden = !page.sourceFile;
    setDisabled(buttons.prev, view.index === 0);
    setDisabled(buttons.next, view.index === src.pages.length - 1);

    const original = page.original || (originalsOf(src.item).length === 1 ? originalsOf(src.item)[0] : null);
    download.hidden = !original?.id;
    if (original?.id) {
      const name = `Download original: ${original.name || "file"}`;
      download.href = `${ORIGINALS_URL}/${encodeURIComponent(original.id)}`;
      download.title = name;
      download.setAttribute("aria-label", name);
    } else {
      download.removeAttribute("href");
    }

    stage.replaceChildren();
    if (page.imageBase64) {
      stage.className = "pv-stage is-image";
      setImageControls(true);
      const img = new Image();
      img.className = "pv-img is-loading";
      img.alt = pageName;
      img.decoding = "async";
      img.draggable = false;
      img.addEventListener("load", () => {
        if (!img.isConnected) return;
        view.nat = { w: img.naturalWidth, h: img.naturalHeight };
        img.style.width = `${view.nat.w}px`;
        img.style.height = `${view.nat.h}px`;
        img.classList.remove("is-loading");
        apply(false);
      });
      img.addEventListener("error", () => {
        if (!img.isConnected) return;
        stage.replaceChildren(textPanel("This page image could not be displayed.", true));
        stage.className = "pv-stage";
        setImageControls(false);
      });
      img.src = page.imageBase64;
      stage.append(img);
    } else {
      stage.className = "pv-stage";
      setImageControls(false);
      const text = page.textExtract || page.rawText || "";
      stage.append(textPanel(text || "No preview is available for this page.", !text));
    }
  }

  function textPanel(text, isEmpty) {
    const panel = document.createElement("div");
    panel.className = "pv-text-panel";
    panel.tabIndex = 0;
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", isEmpty ? "Page preview" : "Extracted text of this page");
    const body = document.createElement("div");
    body.className = `pv-text${isEmpty ? " is-empty" : ""}`;
    body.textContent = text;
    panel.append(body);
    return panel;
  }

  const go = (delta) => {
    const next = view.index + delta;
    if (next >= 0 && next < src.pages.length) show(next);
  };
  const press = (btn, action) => btn.addEventListener("click", () => { if (!isDisabled(btn)) action(); });
  press(buttons.prev, () => go(-1));
  press(buttons.next, () => go(1));
  press(buttons.zoomOut, () => zoomTo(ZoomMath.stepZoom(view.zoom, -1), 0, 0, true));
  press(buttons.zoomIn, () => zoomTo(ZoomMath.stepZoom(view.zoom, 1), 0, 0, true));
  press(buttons.fit, fitToWindow);
  press(buttons.rotate, rotate);
  buttons.close.addEventListener("click", () => closeViewer());

  attachPageViewerGestures(stage, {
    isImage: () => !!view.nat,
    canPan,
    panBy(dx, dy) {
      if (!view.nat) return;
      view.x += dx;
      view.y += dy;
      apply(false);
    },
    zoomBy: (factor, cx, cy) => zoomTo(view.zoom * factor, cx, cy, false),
    toggleZoom: (cx, cy) => (view.zoom > 1 ? fitToWindow() : zoomTo(2.5, cx, cy, true)),
    setDragging(on) {
      view.dragging = on;
      stage.classList.toggle("is-dragging", on);
    }
  });

  dialog.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      // Keep focus inside the viewer
      const focusable = [...dialog.querySelectorAll("button, a[href], [tabindex='0']")].filter(el => el.getClientRects().length);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (arrow && e.shiftKey) {
      // Shift + arrows: move a zoomed page
      if (!view.nat) return;
      view.x -= arrow[0] * PAN_KEY_STEP;
      view.y -= arrow[1] * PAN_KEY_STEP;
      apply(false);
    } else if (e.key === "ArrowLeft") go(-1);
    else if (e.key === "ArrowRight") go(1);
    else if (e.key === "Home") show(0);
    else if (e.key === "End") show(src.pages.length - 1);
    else if (e.key === "+" || e.key === "=") zoomTo(ZoomMath.stepZoom(view.zoom, 1), 0, 0, true);
    else if (e.key === "-" || e.key === "_") zoomTo(ZoomMath.stepZoom(view.zoom, -1), 0, 0, true);
    else if (e.key === "0") fitToWindow();
    else if (e.key === "r" || e.key === "R") rotate();
    else return;
    e.preventDefault();
  });

  // Close on a click on the backdrop (a click that starts and ends on the dialog itself, outside its panels)
  let pressedBackdrop = false;
  dialog.addEventListener("pointerdown", (e) => { pressedBackdrop = e.target === dialog; });
  dialog.addEventListener("click", (e) => { if (e.target === dialog && pressedBackdrop) closeViewer(); });

  const resizeObserver = new ResizeObserver(() => apply(false));
  resizeObserver.observe(stage);

  // Settle directly on close / Esc rather than waiting for the async "close" event (same approach as openDialog)
  let closed = false;
  function closeViewer() {
    if (closed) return;
    closed = true;
    resizeObserver.disconnect();
    if (dialog.open) dialog.close();
    dialog.remove();
    const back = origin?.isConnected ? origin : (buttonFor(pageIdx) || buttonFor(view.index));
    back?.focus();
  }
  dialog.addEventListener("cancel", (e) => { e.preventDefault(); closeViewer(); });
  dialog.addEventListener("close", closeViewer);

  document.body.appendChild(dialog);
  show(pageIdx);
  dialog.showModal();
  stage.focus();
}
