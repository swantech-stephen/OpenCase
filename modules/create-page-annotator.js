// Function Module: createPageAnnotator
/**
 * The annotate mode of the page viewer: draws a page's annotations over its image and lets the user add,
 * select, delete and undo highlights, boxes, pen strokes and text notes. The data and geometry are in
 * page-annotations.js (PageAnnotations) and page-viewer-math.js; this file is only the DOM and pointer handling.
 *
 * opts: {
 *   stage, tools (the toolbar element), toggle (the annotate button),
 *   getGeometry() -> { stageW, stageH, imgW, imgH, rotation, scale } | null, getPan() -> { x, y },
 *   getReadOnly() -> "" or the reason annotations can't be changed, onChange()
 * }
 * Returns { setPage, attach, layout, ignorePointer, handleKey, handleEscape, destroy, isActive }.
 */
window.createPageAnnotator = function createPageAnnotator(opts) {
  const { stage, tools, toggle, getGeometry, getPan, getReadOnly, onChange, onClip, canClip = () => true } = opts;
  const PA = PageAnnotations;
  const histories = new WeakMap();
  const state = { active: false, tool: onClip ? "clip" : "highlight", color: PA.DEFAULT_COLOR, selectedId: "", page: null, draft: null, editor: null };
  let overlay = null;
  let svg = null;
  let pins = null;

  const list = () => (Array.isArray(state.page?.annotations) ? state.page.annotations : []);
  const history = () => {
    if (!state.page) return null;
    if (!histories.has(state.page)) histories.set(state.page, PA.createHistory());
    return histories.get(state.page);
  };
  const locked = () => getReadOnly();
  const find = (id) => list().find(a => a.id === id);
  const status = tools.querySelector("[data-ann-status]");

  function changed() {
    render();
    syncToolbar();
    onChange();
  }

  function mutableList() {
    if (!Array.isArray(state.page.annotations)) state.page.annotations = [];
    return state.page.annotations;
  }

  // ---- drawing the overlay ------------------------------------------------------------------------------

  function attach(img, nat) {
    detachOverlay();
    overlay = document.createElement("div");
    overlay.className = "pv-ann";
    overlay.style.width = `${nat.w}px`;
    overlay.style.height = `${nat.h}px`;
    svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "pv-ann-svg");
    svg.setAttribute("viewBox", `0 0 ${nat.w} ${nat.h}`);
    svg.setAttribute("aria-hidden", "true");
    pins = document.createElement("div");
    pins.className = "pv-ann-pins";
    overlay.append(svg, pins);
    img.after(overlay);
    overlay.dataset.w = nat.w;
    overlay.dataset.h = nat.h;
    render();
  }

  function detachOverlay() {
    closeEditor();
    overlay?.remove();
    overlay = svg = pins = null;
  }

  // Keeps the overlay glued to the image: same transform, plus the scale / rotation pins use to stay upright and the same size
  function layout(transform, scale, rotation, animated = false) {
    if (!overlay) return;
    overlay.classList.toggle("is-animated", animated);
    overlay.style.transform = transform;
    overlay.style.setProperty("--pv-inv", String(1 / scale));
    overlay.style.setProperty("--pv-rot", `${-rotation}deg`);
    if (state.editor) positionEditor();
  }

  function render() {
    if (!overlay) return;
    const w = Number(overlay.dataset.w);
    const h = Number(overlay.dataset.h);
    let markup = PA.svgMarkup(list(), w, h, { selectedId: state.selectedId });
    if (state.draft) markup += PA.svgMarkup([state.draft], w, h);
    const sel = find(state.selectedId);
    if (sel && sel.type !== "note") {
      const b = PA.bounds(sel);
      const pad = 0.004;
      markup += `<rect class="pv-ann-selection" x="${(b.x - pad) * w}" y="${(b.y - pad) * h}" width="${(b.w + 2 * pad) * w}" height="${(b.h + 2 * pad) * h}" />`;
    }
    svg.innerHTML = markup;

    pins.replaceChildren(...PA.notesOf(state.page).map((note, i) => {
      const pin = document.createElement("button");
      pin.type = "button";
      pin.className = "pv-pin";
      pin.dataset.ann = note.id;
      pin.style.left = `${note.x * 100}%`;
      pin.style.top = `${note.y * 100}%`;
      pin.style.setProperty("--swatch", PA.hexFor(note.color));
      pin.textContent = String(i + 1);
      pin.setAttribute("aria-label", `Note ${i + 1}: ${note.text || "empty"}`);
      pin.classList.toggle("is-selected", note.id === state.selectedId);
      pin.addEventListener("pointerdown", e => e.stopPropagation());
      pin.addEventListener("click", e => {
        e.stopPropagation();
        select(note.id);
        openEditor(note.id);
      });
      return pin;
    }));
  }

  // ---- toolbar ------------------------------------------------------------------------------------------

  function syncToolbar() {
    // A locked exhibit's marks can't change, but a note can still be taken from its pages
    const notesOnly = !!locked() && !!onClip && canClip();
    const reason = notesOnly ? "" : locked();
    toggle.setAttribute("aria-pressed", String(state.active));
    toggle.title = reason || (state.active ? "Stop annotating" : notesOnly ? "Take a note from this page (its marks are locked)" : "Annotate this page (take a note, highlight, box, pen)");
    toggle.setAttribute("aria-label", toggle.title);
    toggle.setAttribute("aria-disabled", String(!!reason));
    tools.hidden = !state.active;
    stage.classList.toggle("is-annotating", state.active);
    stage.dataset.annTool = state.active ? state.tool : "";
    tools.querySelectorAll("[data-ann-tool]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.annTool === state.tool)));
    tools.querySelectorAll("[data-ann-color]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.annColor === state.color)));
    const undo = tools.querySelector('[data-ann-action="undo"]');
    const del = tools.querySelector('[data-ann-action="delete"]');
    undo.setAttribute("aria-disabled", String(!(history()?.size > 0)));
    del.setAttribute("aria-disabled", String(!state.selectedId));
    const count = list().length;
    if (status) status.textContent = `${count} mark${count === 1 ? "" : "s"} on this page`;
  }

  function setActive(on) {
    if (on && locked()) {
      if (!(onClip && canClip())) { notify(locked(), "info"); return; }
      state.tool = "clip";
    }
    state.active = on;
    if (!on) { select(""); closeEditor(); }
    syncToolbar();
    stage.focus();
  }

  toggle.addEventListener("click", () => setActive(!state.active));
  tools.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (btn.dataset.annTool) { state.tool = btn.dataset.annTool; if (state.tool !== "select") select(""); syncToolbar(); }
    else if (btn.dataset.annColor) {
      state.color = btn.dataset.annColor;
      const sel = find(state.selectedId);
      if (sel && !locked() && sel.color !== state.color) { history().updated(sel); sel.color = state.color; changed(); return; }
      syncToolbar();
    } else if (btn.dataset.annAction === "undo") undo();
    else if (btn.dataset.annAction === "delete") deleteSelected();
  });

  // ---- actions ------------------------------------------------------------------------------------------

  function select(id) {
    if (state.selectedId === id) return;
    state.selectedId = id;
    if (state.editor && state.editor.id !== id) closeEditor();
    render();
    syncToolbar();
  }

  function add(annotation) {
    mutableList().push(annotation);
    history().added(annotation);
    state.selectedId = annotation.id;
    changed();
  }

  function deleteSelected() {
    if (locked() || !state.selectedId) return;
    const index = list().findIndex(a => a.id === state.selectedId);
    if (index < 0) return;
    const [removed] = list().splice(index, 1);
    history().removed(removed, index);
    state.selectedId = "";
    closeEditor();
    changed();
  }

  function undo() {
    if (locked() || !history()?.size) return;
    history().undo(mutableList());
    if (!find(state.selectedId)) state.selectedId = "";
    closeEditor();
    changed();
  }

  // ---- text note popover --------------------------------------------------------------------------------

  function openEditor(id) {
    const note = find(id);
    if (!note || note.type !== "note") return;
    closeEditor();
    const readOnly = !!locked() || !state.active;
    const box = document.createElement("div");
    box.className = "pv-note-editor";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Text note");
    const text = document.createElement("textarea");
    text.className = "field-input";
    text.rows = 4;
    text.maxLength = PA.MAX_NOTE_LENGTH;
    text.value = note.text || "";
    text.readOnly = readOnly;
    text.placeholder = "Type a comment for this spot on the page";
    text.setAttribute("aria-label", "Note text");
    const actions = document.createElement("div");
    actions.className = "pv-note-actions";
    const done = document.createElement("button");
    done.type = "button";
    done.className = "btn btn-primary";
    done.textContent = readOnly ? "Close" : "Save";
    actions.append(done);
    if (!readOnly) {
      const del = document.createElement("button");
      del.type = "button";
      del.className = "btn btn-danger";
      del.textContent = "Delete";
      del.addEventListener("click", () => { select(id); deleteSelected(); });
      actions.append(del);
    }
    box.append(text, actions);
    for (const type of ["pointerdown", "dblclick", "wheel", "click"]) box.addEventListener(type, e => e.stopPropagation());
    box.addEventListener("keydown", e => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commitEditor(); }
    });
    done.addEventListener("click", commitEditor);
    stage.append(box);
    state.editor = { id, box, text, readOnly, isNew: !note.text };
    positionEditor();
    text.focus();
  }

  function commitEditor() {
    const ed = state.editor;
    if (!ed) return;
    const note = find(ed.id);
    const value = ed.text.value.trim();
    closeEditor();
    if (!note || ed.readOnly || value === (note.text || "")) {
      // A new pin left empty is just discarded
      if (note && !ed.readOnly && !note.text) { state.selectedId = note.id; undo(); }
      return;
    }
    history().updated(note);
    note.text = value;
    changed();
  }

  function closeEditor() {
    if (!state.editor) return;
    state.editor.box.remove();
    state.editor = null;
  }

  function positionEditor() {
    const ed = state.editor;
    const note = ed && find(ed.id);
    const g = getGeometry();
    if (!note || !g) return;
    const p = PageViewerMath.pageToPoint(note.x, note.y, getPan(), g);
    const w = ed.box.offsetWidth || 260;
    const h = ed.box.offsetHeight || 150;
    const left = Math.min(Math.max(8, g.stageW / 2 + p.x + 16), Math.max(8, g.stageW - w - 8));
    const top = Math.min(Math.max(8, g.stageH / 2 + p.y - 12), Math.max(8, g.stageH - h - 8));
    ed.box.style.left = `${left}px`;
    ed.box.style.top = `${top}px`;
  }

  // ---- pointer input ------------------------------------------------------------------------------------

  const DRAW_TOOLS = ["highlight", "box", "pen", "note", "redact"];
  const pagePoint = (e) => {
    const g = getGeometry();
    if (!g) return null;
    const rect = stage.getBoundingClientRect();
    return PageViewerMath.pointToPage(e.clientX - rect.left - rect.width / 2, e.clientY - rect.top - rect.height / 2, getPan(), g);
  };
  const tolerance = () => {
    const g = getGeometry();
    return g ? 8 / (g.scale * Math.sqrt(g.imgW * g.imgH)) : 0.01;
  };

  let gesture = null;
  stage.addEventListener("pointerdown", (e) => {
    if (!state.active || !overlay || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (e.target.closest(".pv-note-editor, .pv-pin")) return;
    const point = pagePoint(e);
    if (!point) return;
    if (state.tool === "select") {
      gesture = { select: true, x: e.clientX, y: e.clientY, point };
      return;
    }
    // Taking a note from an area reads the page and changes nothing on it, so a locked exhibit allows it
    if (state.tool === "clip" ? !canClip() : (locked() || !DRAW_TOOLS.includes(state.tool))) return;
    if (state.tool === "note") {
      if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) return;
      const note = PA.normalize({ type: "note", color: state.color, x: point.x, y: point.y, text: "" });
      add(note);
      openEditor(note.id);
      e.preventDefault();
      return;
    }
    gesture = { id: e.pointerId, start: point, points: [[point.x, point.y]] };
    stage.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  stage.addEventListener("pointermove", (e) => {
    if (!gesture || gesture.select || gesture.id !== e.pointerId) return;
    const point = pagePoint(e);
    if (!point) return;
    if (state.tool === "pen") {
      gesture.points.push([point.x, point.y]);
      state.draft = { id: "draft", type: "pen", color: state.color, points: gesture.points };
    } else {
      const r = PA.rectFromPoints(gesture.start, point);
      // the square for a note is drawn like a box while it's dragged, and kept only if the note asks for it
      state.draft = state.tool === "clip" ? { id: "draft", type: "box", clip: true, color: state.color, ...r } : { id: "draft", type: state.tool, color: state.color, ...r };
    }
    render();
  });

  const finish = (e) => {
    if (!gesture) return;
    const g = gesture;
    gesture = null;
    if (g.select) {
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) select(PA.hitFind(list(), g.point.x, g.point.y, tolerance())?.id || "");
      return;
    }
    if (g.id !== e.pointerId) { gesture = g; return; }
    const draft = state.draft;
    state.draft = null;
    if (draft && draft.clip) {
      render();
      // a click or a sliver isn't an area
      const rect = { x: draft.x, y: draft.y, w: draft.w, h: draft.h };
      if (e.type !== "pointercancel" && rect.w > 0.01 && rect.h > 0.01) onClip(rect, { addBox: locked() ? null : () => add(PA.normalize({ type: "box", color: state.color, ...rect, id: PA.newId() })) });
      return;
    }
    const made = draft && e.type !== "pointercancel" ? PA.normalize({ ...draft, id: PA.newId(), ...(draft.type === "pen" ? { points: PA.simplifyStroke(draft.points) } : {}) }) : null;
    if (made) add(made);
    else render();
  };
  stage.addEventListener("pointerup", finish);
  stage.addEventListener("pointercancel", finish);

  // ---- hooks for the viewer -----------------------------------------------------------------------------

  // True while a drawing tool owns the pointer, so the viewer's own drag-to-pan and double-click-zoom stand down
  function ignorePointer() {
    if (state.active && state.tool === "clip") return canClip();
    return state.active && DRAW_TOOLS.includes(state.tool) && !locked();
  }

  function handleKey(e) {
    if (!state.active || e.target.closest?.("textarea, input")) return false;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") { undo(); return true; }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "Delete" || e.key === "Backspace") && state.selectedId) { deleteSelected(); return true; }
    return false;
  }

  // Esc steps back one level: note popover, then selection, then annotate mode. Returns true when it used the key.
  function handleEscape() {
    if (state.editor) { state.editor.readOnly ? closeEditor() : commitEditor(); return true; }
    if (state.selectedId) { select(""); return true; }
    if (state.active) { setActive(false); return true; }
    return false;
  }

  function setPage(page, annotatable) {
    detachOverlay();
    state.page = page;
    state.selectedId = "";
    state.draft = null;
    gesture = null;
    toggle.hidden = !annotatable;
    if (!annotatable) { state.active = false; }
    syncToolbar();
  }

  syncToolbar();
  return {
    setPage, attach, layout, ignorePointer, handleKey, handleEscape,
    isActive: () => state.active,
    refresh: syncToolbar,
    destroy: detachOverlay
  };
}
