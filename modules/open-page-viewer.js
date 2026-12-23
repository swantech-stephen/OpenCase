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
  const { dialog, label, source, stage, readout, download, buttons, tools } = buildPageViewerDialog();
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

  // Annotate mode (highlights, boxes, pen, notes) on exhibit pages; see create-page-annotator.js
  let annotationsChanged = false;
  const annotator = createPageAnnotator({
    stage, tools, toggle: buttons.annotate,
    getGeometry: () => (view.nat ? geometry() : null),
    getPan: () => ({ x: view.x, y: view.y }),
    getReadOnly: () => (window.isSharedReadOnly
      ? "This case is shared read-only, so annotations can't be changed."
      : (src.item?.filed ? "This exhibit is marked as filed and locked. Unlock it to change its annotations." : "")),
    onChange: () => { annotationsChanged = true; saveCaseState(); },
    // Take a note (page-clip-note.js): the text in a square drawn on the page, with the page it came from
    canClip: () => !window.isSharedReadOnly,
    onClip: (rect, { addBox }) => clipPageToNote({ item: src.item, title: src.title, page: src.pages[view.index], pageIndex: view.index, rect, addBox })
  });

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
    annotator.layout(img.style.transform, g.scale, g.rotation, animate && !view.dragging);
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

    // Clean up a bad scan (#633): any page with a picture, not a recording
    buttons.cleanup.hidden = !!page.media || !/^data:image\//.test(String(page.imageBase64 || "")) || !!window.isSharedReadOnly;
    buttons.translate.hidden = !String(page.rawText || "").trim();
    buttons.readAloud.hidden = !String(page.textExtract || page.rawText || "").trim();
    // Sweep needs a document of several pages with text
    buttons.sweep.hidden = src.pages.filter(p => String(p.rawText || p.textExtract || "").trim()).length < 2 || !DocBrowser.documents(caseData).some(x => x.doc === src.item);
    // Photo forensics (issue #216): exhibit photos, not scanned documents or recordings
    buttons.forensics.hidden = !(kind === "exhibit" && !page.media && page.imageBase64 && (/\.(jpe?g|png|heic|heif|webp|tiff?)$/i.test(page.sourceFile || page.original?.name || "") || /^image\//.test(page.original?.type || "")));
    stage.replaceChildren();
    annotator.setPage(page, kind === "exhibit" && !page.media && !!page.imageBase64);
    if (page.media) {
      stage.className = "pv-stage is-media";
      setImageControls(false);
      stage.append(mediaPanel(page, pageName));
    } else if (page.imageBase64) {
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
        annotator.attach(img, view.nat);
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

  // A recording page: the player (or its slip sheet when it can't play here) and its transcript / notes
  function mediaPanel(page, pageName) {
    const panel = document.createElement("div");
    panel.className = "pv-media";

    const fallback = () => {
      const img = new Image();
      img.className = "pv-media-slip";
      img.alt = pageName;
      if (page.imageBase64) img.src = page.imageBase64;
      const note = document.createElement("p");
      note.className = "pv-media-note";
      note.textContent = "This recording can't be played here. Download the original to listen to or watch it.";
      player.replaceWith(img);
      panel.insertBefore(note, img.nextSibling);
    };

    const url = mediaPlaybackUrl(page);
    const player = document.createElement(page.media.kind === "video" ? "video" : "audio");
    player.className = `pv-player is-${page.media.kind === "video" ? "video" : "audio"}`;
    player.controls = true;
    player.preload = "metadata";
    player.playsInline = true;
    player.setAttribute("aria-label", `${pageName}: ${MediaExhibit.summary(page.media)}`);
    if (page.media.kind === "video" && page.imageBase64) player.poster = page.imageBase64;
    player.addEventListener("error", fallback, { once: true });
    // A citation to a moment ("Exhibit 7, 04:31") opens the viewer at that second (issue #213)
    if (window.pendingMediaSeek != null) {
      const at = window.pendingMediaSeek;
      window.pendingMediaSeek = null;
      player.addEventListener("loadedmetadata", () => { player.currentTime = at; }, { once: true });
      player.dataset.seekTo = String(at);
    }
    panel.append(player);
    // A still from a video, as a citable page of the exhibit (issue #216)
    if (kind === "exhibit" && page.media.kind === "video" && !window.isSharedReadOnly) {
      const grab = document.createElement("button");
      grab.type = "button";
      grab.className = "btn-action pv-capture";
      grab.textContent = "Capture frame";
      grab.title = "Add the frame showing now as a new page of this exhibit";
      const said = document.createElement("span");
      said.className = "pv-capture-note";
      said.setAttribute("role", "status");
      grab.addEventListener("click", () => {
        const added = captureVideoFrame(src.item, player, page);
        if (!added) { said.textContent = "Play or seek the video first."; return; }
        framesAdded = true;
        said.textContent = `Added as Pg ${src.pages.length}: ${added.rawText}.`;
      });
      panel.append(grab, said);
    }
    if (url) player.src = url;
    else queueMicrotask(fallback);

    const info = document.createElement("p");
    info.className = "pv-media-info";
    info.textContent = MediaExhibit.summary(page.media);
    panel.append(info);

    const readOnly = !!window.isSharedReadOnly;
    // Clip part of it, with captions, as a new exhibit with a certificate (issue #277)
    if (kind === "exhibit" && !readOnly && url) panel.append(clipControls({ page, player, exhibit: src.item }));
    const fieldId = `pvTranscript${Date.now()}`;
    const label = document.createElement("label");
    label.className = "field-label";
    label.htmlFor = fieldId;
    label.textContent = "Transcript or notes";
    const transcript = document.createElement("textarea");
    transcript.id = fieldId;
    transcript.className = "field-input pv-transcript";
    transcript.rows = 6;
    transcript.value = page.rawText || "";
    transcript.readOnly = readOnly;
    transcript.placeholder = readOnly ? "No transcript has been entered." : "Type or paste what is said, with times (for example 0:42). The AI and the binder use this text.";
    let saveTimer = null;
    transcript.addEventListener("input", () => {
      page.rawText = transcript.value;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { saveCaseState(); transcriptChanged = true; }, 300);
    });
    if (kind === "exhibit") {
      panel.append(transcriptBlock({ page, player, exhibit: src.item, readOnly, rerender: () => show(view.index) }));
    }
    // With a machine transcript, the text comes from it; the notes box is for recordings without one
    if (!page.transcript) panel.append(label, transcript);
    return panel;
  }
  let transcriptChanged = false;
  let framesAdded = false;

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
  press(buttons.forensics, () => openPhotoForensics(src.item, view.index, src.title));
  press(buttons.translate, () => openPageTranslation(src.item, view.index, src.title));
  press(buttons.cleanup, async () => { await openPageCleanup(src.item, view.index + 1); show(view.index); });
  press(buttons.sweep, () => { const d = DocBrowser.documents(caseData).find(x => x.doc === src.item); if (d) openDocSweep(d.ref); });
  press(buttons.readAloud, () => { const pg = src.pages[view.index]; readAloud(pg.textExtract || pg.rawText || "", buttons.readAloud); });
  buttons.close.addEventListener("click", () => closeViewer());

  attachPageViewerGestures(stage, {
    isImage: () => !!view.nat,
    ignorePointer: () => annotator.ignorePointer(),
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
    if (annotator.handleKey(e)) { e.preventDefault(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Typing a transcript, or using the player's own keys, must not page or zoom the viewer
    if (e.target.closest?.("textarea, input, audio, video")) return;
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
    annotator.destroy();
    stage.querySelectorAll("audio, video").forEach(player => player.pause());
    if (dialog.open) dialog.close();
    dialog.remove();
    // A transcript typed in the viewer shows up in the page cards and case context
    if (transcriptChanged || annotationsChanged || framesAdded || stage.querySelector(".pv-transcript")) { saveCaseState(); renderAll(); }
    const back = origin?.isConnected ? origin : (buttonFor(pageIdx) || buttonFor(view.index));
    back?.focus();
  }
  dialog.addEventListener("cancel", (e) => { e.preventDefault(); if (!annotator.handleEscape()) closeViewer(); });
  dialog.addEventListener("close", closeViewer);

  document.body.appendChild(dialog);
  show(pageIdx);
  dialog.showModal();
  stage.focus();
}
