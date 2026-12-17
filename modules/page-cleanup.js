// Shared module: PageCleanup (#633). Cleaning up a bad scan before it is read again: turn a sideways page, straighten
// a tilted one, crop away the scanner bed around the paper and raise faint contrast. Pure logic on grayscale pixel
// arrays, so it is tested in Node; the browser draws the result on a canvas (open-page-cleanup.js).
//
// The cleaned copy waits beside the page as a suggestion. Taking it keeps the original picture and text on the page
// (cleanupOriginal, whose imageBase64 is stored apart like any page image), so it can always be put back.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PageCleanup = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const MAX_SKEW = 6;      // degrees either way
  const SKEW_STEP = 0.25;
  const MIN_SKEW = 0.4;    // smaller tilts aren't worth a resample

  /** Luminance (0–255) of RGBA pixels */
  function gray(rgba, w, h) {
    const out = new Uint8Array(w * h);
    for (let i = 0, j = 0; j < out.length; i += 4, j += 1) out[j] = (rgba[i] * 299 + rgba[i + 1] * 587 + rgba[i + 2] * 114) / 1000;
    return out;
  }

  /** The value below which `p` of the pixels fall */
  function percentile(g, p) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < g.length; i += 1) hist[g[i]] += 1;
    const target = p * g.length;
    let seen = 0;
    for (let v = 0; v < 256; v += 1) { seen += hist[v]; if (seen >= target) return v; }
    return 255;
  }

  /** Darkest ink and the paper's shade; null when the page already uses the full range */
  function levels(g) {
    const lo = percentile(g, 0.02), hi = percentile(g, 0.95);
    if (hi - lo < 24) return null;                    // blank or a flat photo: nothing to stretch
    if (lo <= 30 && hi >= 225) return null;           // already crisp
    return { lo, hi };
  }

  /** Stretches RGBA pixels so `lo` becomes black and `hi` white, in place */
  function applyLevels(rgba, { lo, hi }) {
    const span = Math.max(1, hi - lo);
    for (let i = 0; i < rgba.length; i += 4) {
      for (let c = 0; c < 3; c += 1) {
        const v = (rgba[i + c] - lo) * 255 / span;
        rgba[i + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
    return rgba;
  }

  const inkThreshold = g => {
    const lo = percentile(g, 0.02), hi = percentile(g, 0.9);
    return (lo + hi) / 2;
  };

  /** Dark-pixel coordinates (sampled so a big page stays quick) */
  function inkPoints(g, w, h, limit = 40000) {
    const t = inkThreshold(g);
    const pts = [];
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (g[y * w + x] < t) pts.push(x, y);
    if (pts.length / 2 <= limit) return pts;
    const step = Math.ceil(pts.length / 2 / limit);
    const out = [];
    for (let i = 0; i < pts.length; i += 2 * step) out.push(pts[i], pts[i + 1]);
    return out;
  }

  /**
   * The tilt of the text lines in degrees (positive: lines run down to the right). Sheared row profiles are
   * sharpest when the shear matches the tilt.
   */
  function skew(g, w, h, opts) {
    return sharpest(inkPoints(g, w, h), w, h, opts).angle;
  }

  /** The shear that lines up the ink in rows best: { angle, score } (score: how bunched the rows are) */
  function sharpest(pts, w, h, { max = MAX_SKEW, step = SKEW_STEP } = {}) {
    if (pts.length < 200) return { angle: 0, score: 0 };
    let best = 0, bestScore = -1;
    const pad = Math.ceil(w * Math.tan(max * Math.PI / 180)) + 1;
    const n = pts.length / 2;
    for (let a = -max; a <= max + 1e-9; a += step) {
      const t = Math.tan(a * Math.PI / 180);
      const rows = new Float64Array(h + 2 * pad);
      for (let i = 0; i < pts.length; i += 2) {
        const y = Math.round(pts[i + 1] - pts[i] * t) + pad;
        if (y >= 0 && y < rows.length) rows[y] += 1;
      }
      let sq = 0;
      for (let i = 0; i < rows.length; i += 1) sq += rows[i] * rows[i];
      const s = sq / n;
      if (s > bestScore + 1e-9 || (Math.abs(s - bestScore) <= 1e-9 && Math.abs(a) < Math.abs(best))) { bestScore = s; best = a; }
    }
    return { angle: Math.round(best * 100) / 100, score: bestScore };
  }

  /** True when the text seems to run up and down (the page was scanned sideways) */
  function sideways(g, w, h) {
    const pts = inkPoints(g, w, h);
    if (pts.length < 400) return false;
    const across = sharpest(pts, w, h, { step: 1 });
    const swapped = [];
    for (let i = 0; i < pts.length; i += 2) swapped.push(pts[i + 1], pts[i]);
    const down = sharpest(swapped, h, w, { step: 1 });
    return down.score > across.score * 1.5;
  }

  /**
   * The paper inside a darker scanner bed or a photo's background: { x, y, w, h }, or null when the page already
   * fills the picture.
   */
  function paperBounds(g, w, h) {
    const lo = percentile(g, 0.05), hi = percentile(g, 0.95);
    if (hi - lo < 40) return null;
    const t = lo + (hi - lo) * 0.6;
    const rowOk = y => { let n = 0; for (let x = 0; x < w; x += 1) if (g[y * w + x] >= t) n += 1; return n / w > 0.5; };
    const colOk = x => { let n = 0; for (let y = 0; y < h; y += 1) if (g[y * w + x] >= t) n += 1; return n / h > 0.5; };
    let top = 0; while (top < h && !rowOk(top)) top += 1;
    let bottom = h - 1; while (bottom > top && !rowOk(bottom)) bottom -= 1;
    let left = 0; while (left < w && !colOk(left)) left += 1;
    let right = w - 1; while (right > left && !colOk(right)) right -= 1;
    const box = { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
    // Ignore a crop of almost nothing, and one that would throw away most of the page (wrong guess)
    if (box.w * box.h < w * h * 0.3) return null;
    if (left < w * 0.02 && top < h * 0.02 && w - 1 - right < w * 0.02 && h - 1 - bottom < h * 0.02) return null;
    return box;
  }

  /**
   * What to do to one page: { rotate (0, 90, 180, 270), deskew (degrees to turn back), crop (fractions of the
   * picture after turning) or null, levels or null }. `g` is the page in grayscale at analysis size.
   * Overrides from the person (rotate, deskew, crop, contrast: false) win over the guesses.
   */
  function plan(g, w, h, opts = {}) {
    // Text is judged inside the paper, away from its edges, so a dark scanner bed or a crooked paper edge
    // doesn't pass for a line of text
    const inner0 = interior(g, w, h, paperBounds(g, w, h));
    let rotate = Number.isFinite(opts.rotate) ? ((opts.rotate % 360) + 360) % 360 : (sideways(inner0.g, inner0.w, inner0.h) ? 90 : 0);
    let gg = g, ww = w, hh = h;
    if (rotate) ({ g: gg, w: ww, h: hh } = turn(g, w, h, rotate));
    const b = paperBounds(gg, ww, hh);
    const inner = interior(gg, ww, hh, b);
    let tilt = 0;
    if (opts.deskew !== false) {
      tilt = Number.isFinite(opts.deskew) ? opts.deskew : skew(inner.g, inner.w, inner.h);
      if (Math.abs(tilt) < MIN_SKEW) tilt = 0;
    }
    // Crop is measured after straightening, so a crooked paper edge doesn't leave dark slivers
    let crop = null;
    if (opts.crop !== false) {
      const st = tilt ? straighten(gg, ww, hh, tilt) : { g: gg, w: ww, h: hh };
      const sb = paperBounds(st.g, st.w, st.h);
      if (sb) crop = { x: sb.x / st.w, y: sb.y / st.h, w: sb.w / st.w, h: sb.h / st.h };
    }
    const lv = opts.contrast === false ? null : levels(inner.g);
    return { rotate, deskew: tilt, crop, levels: lv };
  }

  /**
   * Grayscale turned back by a tilt (as the canvas does it: the picture grows to fit, corners filled with `fill`).
   * Nearest pixel; for measuring only.
   */
  function straighten(g, w, h, tilt, fill = 0) {
    const rad = -tilt * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
    const nw = Math.max(1, Math.round(Math.abs(w * cos) + Math.abs(h * sin)));
    const nh = Math.max(1, Math.round(Math.abs(w * sin) + Math.abs(h * cos)));
    const out = new Uint8Array(nw * nh).fill(fill);
    for (let y = 0; y < nh; y += 1) for (let x = 0; x < nw; x += 1) {
      const dx = x - nw / 2, dy = y - nh / 2;
      const sx = Math.round(dx * cos + dy * sin + w / 2), sy = Math.round(-dx * sin + dy * cos + h / 2);
      if (sx >= 0 && sy >= 0 && sx < w && sy < h) out[y * nw + x] = g[sy * w + sx];
    }
    return { g: out, w: nw, h: nh };
  }

  /** The middle of a box (or of the whole picture), 8% in from each side */
  function interior(g, w, h, box) {
    const bx = box || { x: 0, y: 0, w, h };
    const x0 = Math.round(bx.x + bx.w * 0.08), y0 = Math.round(bx.y + bx.h * 0.08);
    const iw = Math.max(1, Math.round(bx.w * 0.84)), ih = Math.max(1, Math.round(bx.h * 0.84));
    const out = new Uint8Array(iw * ih);
    for (let y = 0; y < ih; y += 1) for (let x = 0; x < iw; x += 1) out[y * iw + x] = g[(y0 + y) * w + (x0 + x)];
    return { g: out, w: iw, h: ih };
  }

  /** Grayscale turned by a quarter, half or three-quarter turn clockwise */
  function turn(g, w, h, deg) {
    const q = ((Math.round(deg / 90) % 4) + 4) % 4;
    if (!q) return { g, w, h };
    const nw = q % 2 ? h : w, nh = q % 2 ? w : h;
    const out = new Uint8Array(g.length);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      let nx, ny;
      if (q === 1) { nx = h - 1 - y; ny = x; }
      else if (q === 2) { nx = w - 1 - x; ny = h - 1 - y; }
      else { nx = y; ny = w - 1 - x; }
      out[ny * nw + nx] = g[y * w + x];
    }
    return { g: out, w: nw, h: nh };
  }

  /** Plain words for what a plan does, for the person comparing */
  function describe(p) {
    if (!p) return [];
    const out = [];
    if (p.rotate) out.push(p.rotate === 180 ? "Turned the page right way up" : `Turned ${p.rotate === 90 ? "a quarter turn right" : "a quarter turn left"}`);
    if (p.deskew) out.push(`Straightened ${Math.abs(p.deskew).toFixed(1)}°`);
    if (p.crop) out.push("Cropped to the page");
    if (p.levels) out.push("Raised contrast");
    return out;
  }

  const isEmpty = p => !p || (!p.rotate && !p.deskew && !p.crop && !p.levels);

  /** Leaves the cleaned copy beside the page as a suggestion */
  function suggest(page, { imageBase64, text = null, steps = [], at = new Date().toISOString(), reader = "" } = {}) {
    if (!page || !/^data:image\//.test(str(imageBase64))) return null;
    page.cleanupSuggestion = { imageBase64, text: text == null ? null : str(text).replace(/\r/g, "").trim(), steps: steps.slice(), at, reader: str(reader) };
    return page.cleanupSuggestion;
  }

  /** Puts the cleaned picture (and its new text, if read) on the page, keeping the original: true when applied */
  function accept(page, { text = true } = {}) {
    const s = page && page.cleanupSuggestion;
    if (!s) return false;
    if (!page.cleanupOriginal) page.cleanupOriginal = { imageBase64: page.imageBase64, rawText: str(page.rawText), textSource: str(page.textSource) };
    page.imageBase64 = s.imageBase64;
    if (text && s.text) { page.rawText = s.text; page.textSource = "cleanup"; }
    page.cleanedUp = { at: s.at, steps: s.steps.slice(), reader: s.reader };
    delete page.cleanupSuggestion;
    return true;
  }

  function dismiss(page) {
    if (!page || !page.cleanupSuggestion) return false;
    delete page.cleanupSuggestion;
    return true;
  }

  /** Puts the original picture and text back: true when undone */
  function undo(page) {
    const o = page && page.cleanupOriginal;
    if (!o) return false;
    if (o.imageBase64) page.imageBase64 = o.imageBase64;
    page.rawText = o.rawText;
    if (o.textSource) page.textSource = o.textSource; else delete page.textSource;
    delete page.cleanupOriginal;
    delete page.cleanedUp;
    return true;
  }

  /** Pages with a cleaned copy waiting, and pages already cleaned (for undo) */
  function pages(caseData, docs) {
    const waiting = [], done = [];
    (docs || []).forEach(doc => (doc.pages || []).forEach((p, i) => {
      const label = doc.id || doc.name || doc.label || "Document";
      if (p.cleanupSuggestion) waiting.push({ doc, label, page: i + 1, suggestion: p.cleanupSuggestion, text: str(p.rawText) });
      if (p.cleanupOriginal) done.push({ doc, label, page: i + 1, steps: (p.cleanedUp && p.cleanedUp.steps) || [] });
    }));
    return { waiting, done };
  }

  return { MAX_SKEW, MIN_SKEW, gray, percentile, levels, applyLevels, skew, straighten, sideways, paperBounds, plan, turn, describe, isEmpty, suggest, accept, dismiss, undo, pages };
});
