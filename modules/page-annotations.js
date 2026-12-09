// Pure logic for exhibit page annotations (no DOM): shapes, validation, hit testing, undo history, SVG markup.
//
// Annotations live on the page object as page.annotations = [ ... ] in page-normalized coordinates:
// x and y run 0-1 across the unrotated page image (0,0 = top left), so they stay aligned at any zoom, pan or rotation.
//   highlight / box / redact: { id, type, color, x, y, w, h }   (redact: blacked out when the page is produced, #119)
//   pen:             { id, type, color, points: [[x, y], ...] }
//   note:            { id, type, color, x, y, text }
//
// Dual-format: require()d in tests and server code, imported as a module in the browser (sets window.PageAnnotations).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PageAnnotations = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const TYPES = ["highlight", "box", "pen", "note", "redact"];
  const COLORS = {
    yellow: { label: "Yellow", hex: "#f5c400" },
    green: { label: "Green", hex: "#1fa855" },
    red: { label: "Red", hex: "#d92d20" },
    blue: { label: "Blue", hex: "#2563eb" }
  };
  const DEFAULT_COLOR = "yellow";
  const MAX_NOTE_LENGTH = 2000;
  const MAX_PEN_POINTS = 600;
  const MIN_SIZE = 0.004; // smaller than this is a stray click, not a rectangle

  const clamp01 = (n) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
  const round = (n) => Math.round(n * 10000) / 10000;
  const isType = (t) => TYPES.includes(t);
  const colorKey = (c) => (Object.prototype.hasOwnProperty.call(COLORS, c) ? c : DEFAULT_COLOR);
  const hexFor = (c) => COLORS[colorKey(c)].hex;

  let counter = 0;
  function newId() {
    counter += 1;
    return `an_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  // Rectangle (x, y, w, h) spanning two corner points, clamped to the page
  function rectFromPoints(a, b) {
    const x1 = clamp01(Math.min(a.x, b.x));
    const y1 = clamp01(Math.min(a.y, b.y));
    const x2 = clamp01(Math.max(a.x, b.x));
    const y2 = clamp01(Math.max(a.y, b.y));
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }

  // Thins a freehand stroke: drops points closer than minDist to the last kept one and caps the count
  function simplifyStroke(points, minDist = 0.002, maxPoints = MAX_PEN_POINTS) {
    if (!Array.isArray(points) || points.length === 0) return [];
    let kept = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const last = kept[kept.length - 1];
      const isEnd = i === points.length - 1;
      if (Math.hypot(points[i][0] - last[0], points[i][1] - last[1]) >= minDist || isEnd) kept.push(points[i]);
    }
    while (kept.length > maxPoints) kept = kept.filter((_, i) => i % 2 === 0 || i === kept.length - 1);
    return kept;
  }

  // A clean annotation from untrusted data (old saves, imports), or null when it can't be drawn
  function normalize(raw) {
    if (!raw || typeof raw !== "object" || !isType(raw.type)) return null;
    const base = { id: typeof raw.id === "string" && raw.id ? raw.id : newId(), type: raw.type, color: colorKey(raw.color) };
    if (raw.type === "highlight" || raw.type === "box" || raw.type === "redact") {
      const x = Number(raw.x), y = Number(raw.y);
      const rect = rectFromPoints({ x, y }, { x: x + Number(raw.w), y: y + Number(raw.h) });
      if (!(rect.w >= MIN_SIZE && rect.h >= MIN_SIZE)) return null;
      return { ...base, x: round(rect.x), y: round(rect.y), w: round(rect.w), h: round(rect.h) };
    }
    if (raw.type === "pen") {
      if (!Array.isArray(raw.points)) return null;
      const pts = raw.points
        .filter(p => Array.isArray(p) && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
        .map(p => [round(clamp01(Number(p[0]))), round(clamp01(Number(p[1])))]);
      const points = simplifyStroke(pts);
      return points.length >= 2 ? { ...base, points } : null;
    }
    if (!Number.isFinite(Number(raw.x)) || !Number.isFinite(Number(raw.y))) return null;
    return { ...base, x: round(clamp01(Number(raw.x))), y: round(clamp01(Number(raw.y))), text: String(raw.text ?? "").slice(0, MAX_NOTE_LENGTH) };
  }

  // A cleaned copy of a page's annotation list ([] for anything that isn't one)
  function normalizeList(list) {
    return Array.isArray(list) ? list.map(normalize).filter(Boolean) : [];
  }

  // Cleans every page's annotations in place; pages without any carry no annotations key
  function normalizePages(pages) {
    (Array.isArray(pages) ? pages : []).forEach(page => {
      if (!page || typeof page !== "object") return;
      const list = normalizeList(page.annotations);
      if (list.length) page.annotations = list;
      else delete page.annotations;
    });
  }

  // Smallest rectangle around an annotation: { x, y, w, h }
  function bounds(a) {
    if (a.type === "pen") {
      const xs = a.points.map(p => p[0]);
      const ys = a.points.map(p => p[1]);
      const x = Math.min(...xs), y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }
    if (a.type === "note") return { x: a.x, y: a.y, w: 0, h: 0 };
    return { x: a.x, y: a.y, w: a.w, h: a.h };
  }

  function distanceToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  // Does the page point (x, y) touch the annotation? tol is in page units (about 8 screen pixels / page size).
  // Highlights are hit anywhere inside; boxes and pen strokes only on their lines.
  function hitTest(a, x, y, tol = 0.01) {
    if (a.type === "highlight" || a.type === "redact") return x >= a.x - tol && x <= a.x + a.w + tol && y >= a.y - tol && y <= a.y + a.h + tol;
    if (a.type === "box") {
      const inOuter = x >= a.x - tol && x <= a.x + a.w + tol && y >= a.y - tol && y <= a.y + a.h + tol;
      const inInner = x > a.x + tol && x < a.x + a.w - tol && y > a.y + tol && y < a.y + a.h - tol;
      return inOuter && !inInner;
    }
    if (a.type === "pen") {
      for (let i = 1; i < a.points.length; i++) {
        if (distanceToSegment(x, y, a.points[i - 1][0], a.points[i - 1][1], a.points[i][0], a.points[i][1]) <= tol) return true;
      }
      return false;
    }
    return Math.hypot(x - a.x, y - a.y) <= tol * 1.6;
  }

  // The topmost annotation under a point (later ones are drawn on top), or null
  function hitFind(list, x, y, tol) {
    for (let i = (list || []).length - 1; i >= 0; i--) if (hitTest(list[i], x, y, tol)) return list[i];
    return null;
  }

  // Undo history for one viewing session. Each entry undoes one action on the list.
  function createHistory() {
    const stack = [];
    const copy = (a) => JSON.parse(JSON.stringify(a));
    return {
      get size() { return stack.length; },
      added(a) { stack.push({ op: "add", id: a.id }); },
      removed(a, index) { stack.push({ op: "remove", annotation: copy(a), index }); },
      updated(before) { stack.push({ op: "update", annotation: copy(before) }); },
      clear() { stack.length = 0; },
      // Reverses the last action on list (mutating it); returns the entry undone, or null
      undo(list) {
        const entry = stack.pop();
        if (!entry) return null;
        if (entry.op === "add") {
          const i = list.findIndex(a => a.id === entry.id);
          if (i >= 0) list.splice(i, 1);
        } else if (entry.op === "remove") {
          list.splice(Math.min(entry.index, list.length), 0, entry.annotation);
        } else {
          const i = list.findIndex(a => a.id === entry.annotation.id);
          if (i >= 0) list[i] = entry.annotation;
        }
        return entry;
      }
    };
  }

  const num = (n) => String(round(n));

  function escapeAttr(s) {
    return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // SVG inner markup for a page's annotations, drawn in an imgW x imgH pixel box (the image's natural size).
  // kinds: which shapes to include (notes are pins, drawn separately). Shared by the viewer and the binder export.
  function svgMarkup(list, imgW, imgH, { kinds = ["highlight", "box", "pen", "redact"], selectedId = "" } = {}) {
    const stroke = Math.max(2, Math.round(Math.min(imgW, imgH) / 260));
    return (list || []).filter(a => a.type !== "note" && kinds.includes(a.type)).map(a => {
      const hex = hexFor(a.color);
      const sel = a.id === selectedId ? ' data-selected="true"' : "";
      const attrs = `data-ann="${escapeAttr(a.id)}" class="ann-mark ann-${a.type}"${sel}`;
      if (a.type === "highlight") {
        return `<rect ${attrs} x="${num(a.x * imgW)}" y="${num(a.y * imgH)}" width="${num(a.w * imgW)}" height="${num(a.h * imgH)}" fill="${hex}" fill-opacity="0.38" />`;
      }
      if (a.type === "redact") {
        // Dark but see-through on screen, so what is redacted can still be checked; solid black when produced
        return `<rect ${attrs} x="${num(a.x * imgW)}" y="${num(a.y * imgH)}" width="${num(a.w * imgW)}" height="${num(a.h * imgH)}" fill="#000" fill-opacity="0.55" stroke="#000" stroke-width="${stroke}" stroke-dasharray="${stroke * 3} ${stroke * 2}" />`;
      }
      if (a.type === "box") {
        return `<rect ${attrs} x="${num(a.x * imgW)}" y="${num(a.y * imgH)}" width="${num(a.w * imgW)}" height="${num(a.h * imgH)}" fill="none" stroke="${hex}" stroke-width="${stroke}" />`;
      }
      const d = a.points.map((p, i) => `${i ? "L" : "M"}${num(p[0] * imgW)} ${num(p[1] * imgH)}`).join(" ");
      return `<path ${attrs} d="${d}" fill="none" stroke="${hex}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" />`;
    }).join("");
  }

  // The text notes on a page, in the order they were made (numbered from 1 wherever they are shown)
  function notesOf(page) {
    return (Array.isArray(page?.annotations) ? page.annotations : []).filter(a => a.type === "note");
  }

  // Counts for a page: { total, notes }
  function summary(page) {
    const list = Array.isArray(page?.annotations) ? page.annotations : [];
    return { total: list.length, notes: list.filter(a => a.type === "note").length };
  }

  // Every text note in an exhibit: [{ pageIndex, number, text, color, id }]
  function exhibitNotes(exhibit) {
    const out = [];
    (exhibit?.pages || []).forEach((page, pageIndex) => {
      notesOf(page).forEach((n, i) => out.push({ pageIndex, number: i + 1, text: n.text, color: n.color, id: n.id }));
    });
    return out;
  }

  return { TYPES, COLORS, DEFAULT_COLOR, MAX_NOTE_LENGTH, clamp01, hexFor, newId, rectFromPoints, simplifyStroke, normalize, normalizeList, normalizePages, bounds, hitTest, hitFind, createHistory, svgMarkup, notesOf, summary, exhibitNotes, escapeAttr };
});
