// Doc edges (#1248): finds a sheet of paper in a camera frame and flattens it. Used by the Scanner app's quick scan
// on the phone (served at /companion/doc-edges.js) and tested in Node. Pure logic on pixel arrays:
//   detect(gray, w, h)   the paper's four corners in a small frame, or null
//   tracker()            waits for the paper to hold still, says when to snap, then waits for the next paper
//   warp(rgba, w, h, corners, outW, outH)   the paper pulled square, as RGBA
// The paper is found as the largest bright area that stands out from what's around it (paper on a table), its outline
// reduced to the four-cornered shape that covers most of it.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DocEdges = factory();
})(typeof self !== "undefined" ? self : this, function () {
  /** RGBA to gray (0-255), one byte per pixel */
  function gray(rgba, w, h) {
    const g = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
    return g;
  }

  function blur(g, w, h) {
    const out = new Uint8Array(g.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; s += g[yy * w + xx]; n++; } }
      out[y * w + x] = s / n;
    }
    return out;
  }

  /** Otsu's threshold: the gray level that best splits the frame in two */
  function otsu(g) {
    const hist = new Array(256).fill(0);
    for (let i = 0; i < g.length; i++) hist[g[i]]++;
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sumB = 0, wB = 0, best = 0, t = 127;
    for (let i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue;
      const wF = g.length - wB; if (!wF) break;
      sumB += i * hist[i];
      const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; t = i; }
    }
    return t;
  }

  /** The largest 4-connected area of mask==1: { pixels: Int32Array of indices, count } */
  function largest(mask, w, h) {
    const seen = new Uint8Array(mask.length), stack = new Int32Array(mask.length);
    let best = null;
    for (let s = 0; s < mask.length; s++) {
      if (!mask[s] || seen[s]) continue;
      let top = 0, count = 0; stack[top++] = s; seen[s] = 1;
      const list = [];
      while (top) {
        const p = stack[--top]; list.push(p); count++;
        const x = p % w, y = (p - x) / w;
        if (x > 0 && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[top++] = p - 1; }
        if (x < w - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[top++] = p + 1; }
        if (y > 0 && mask[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[top++] = p - w; }
        if (y < h - 1 && mask[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[top++] = p + w; }
      }
      if (!best || count > best.count) best = { pixels: list, count };
    }
    return best;
  }

  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  /** Convex hull (Andrew's monotone chain), counter-clockwise in image coordinates */
  function hull(points) {
    const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const lower = [], upper = [];
    for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
  }
  function area(q) { let s = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; }

  /** The four hull points enclosing the most area: starts from the extreme corners and improves one corner at a time */
  function quad(hp) {
    if (hp.length < 4) return null;
    const by = f => hp.reduce((m, p) => (f(p) > f(m) ? p : m), hp[0]);
    let q = [by(p => -(p[0] + p[1])), by(p => p[0] - p[1]), by(p => p[0] + p[1]), by(p => p[1] - p[0])];
    const idx = q.map(p => hp.indexOf(p));
    if (new Set(idx).size < 4) return null;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (let k = 0; k < 4; k++) {
        const prev = idx[(k + 3) % 4], next = idx[(k + 1) % 4];
        let bestI = idx[k], bestA = area(idx.map(i => hp[i]));
        // only points between this corner's neighbours along the hull keep the shape in order
        for (let i = (prev + 1) % hp.length; i !== next; i = (i + 1) % hp.length) {
          const t = idx.slice(); t[k] = i;
          const a = area(t.map(j => hp[j]));
          if (a > bestA + 1e-9) { bestA = a; bestI = i; }
        }
        if (bestI !== idx[k]) { idx[k] = bestI; moved = true; }
      }
      if (!moved) break;
    }
    return idx.map(i => hp[i]);
  }

  /** Puts four corners in order: top left, top right, bottom right, bottom left */
  function order(q) {
    const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
    const s = q.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
    let start = 0;
    s.forEach((p, i) => { if (p[0] + p[1] < s[start][0] + s[start][1]) start = i; });
    return [0, 1, 2, 3].map(i => s[(start + i) % 4]);
  }
  function angleAt(a, b, c) {
    const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    const d = Math.hypot(...v1) * Math.hypot(...v2);
    return d ? (Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d))) * 180) / Math.PI : 0;
  }

  /**
   * The paper in a small gray frame: { corners: [[x, y] x4 as fractions of the frame], area, fill, contrast } or null.
   * minArea is the smallest share of the frame the paper must cover.
   */
  function detect(g0, w, h, { minArea = 0.12, minContrast = 28 } = {}) {
    if (!g0 || w < 16 || h < 16) return null;
    const g = blur(g0, w, h), t = otsu(g);
    const mask = new Uint8Array(g.length);
    let inSum = 0, inN = 0, outSum = 0, outN = 0;
    for (let i = 0; i < g.length; i++) { if (g[i] > t) { mask[i] = 1; inSum += g[i]; inN++; } else { outSum += g[i]; outN++; } }
    if (!inN || !outN || inSum / inN - outSum / outN < minContrast) return null;
    const blob = largest(mask, w, h);
    if (!blob || blob.count < w * h * minArea) return null;
    // the outline: pixels of the area next to something that isn't
    const edge = [];
    for (const p of blob.pixels) {
      const x = p % w, y = (p - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !mask[p - 1] || !mask[p + 1] || !mask[p - w] || !mask[p + w]) edge.push([x, y]);
    }
    const q0 = quad(hull(edge));
    if (!q0) return null;
    const q = order(q0), a = area(q);
    if (a < w * h * minArea || a > w * h * 0.97) return null;
    const fill = blob.count / a;
    if (fill < 0.8 || fill > 1.15) return null;
    for (let i = 0; i < 4; i++) { const ang = angleAt(q[(i + 3) % 4], q[i], q[(i + 1) % 4]); if (ang < 50 || ang > 130) return null; }
    // a paper cut off by the frame's edge on two or more sides isn't the whole page
    const onEdge = side => q.filter(p => side(p)).length >= 2;
    const cut = [p => p[0] <= 1, p => p[1] <= 1, p => p[0] >= w - 2, p => p[1] >= h - 2].filter(onEdge).length;
    if (cut >= 2) return null;
    return { corners: q.map(([x, y]) => [(x + 0.5) / w, (y + 0.5) / h]), area: a / (w * h), fill, contrast: inSum / inN - outSum / outN };
  }

  const moved = (a, b) => Math.max(...a.corners.map((p, i) => Math.hypot(p[0] - b.corners[i][0], p[1] - b.corners[i][1])));

  /**
   * Decides when to snap. Call step(found, now) for each frame; it returns { snap, hint, state }.
   * searching → (paper seen) holding → (still for holdMs) snap → taken → (that paper gone or moved) searching
   */
  function tracker({ holdMs = 700, still = 0.02, goneMs = 500, newPaper = 0.12 } = {}) {
    let state = "searching", since = 0, last = null, taken = null, missing = 0;
    return {
      get state() { return state; },
      reset() { state = "searching"; since = 0; last = null; taken = null; missing = 0; },
      /** The paper was snapped by hand: wait for the next one, as after a snap */
      took(found) { taken = found || last; state = "taken"; missing = 0; },
      step(found, now) {
        if (state === "taken") {
          if (!found) { if (!missing) missing = now; if (now - missing >= goneMs) { state = "searching"; taken = null; } }
          else { missing = 0; if (taken && moved(found, taken) > newPaper) { state = "searching"; taken = null; } }
          if (state === "taken") return { snap: false, state, hint: "Got it. Put down the next one." };
        }
        if (!found) { state = "searching"; last = null; return { snap: false, state, hint: "Put a paper on a darker surface and hold the phone over it" }; }
        if (state === "searching" || !last || moved(found, last) > still) { state = "holding"; since = now; last = found; return { snap: false, state, hint: "Hold still…" }; }
        last = found;
        if (now - since >= holdMs) { state = "taken"; taken = found; missing = 0; return { snap: true, state, hint: "Got it. Put down the next one." }; }
        return { snap: false, state, hint: "Hold still…" };
      }
    };
  }

  /** Solves the 8 numbers of the map from the unit square's corners to q (projective) */
  function homography(q) {
    const src = [[0, 0], [1, 0], [1, 1], [0, 1]], A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = q[i];
      A.push([x, y, 1, 0, 0, 0, -x * u, -y * u]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -x * v, -y * v]); b.push(v);
    }
    // Gaussian elimination with partial pivoting
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = A[r][c] / A[c][c];
        for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
        b[r] -= f * b[c];
      }
    }
    return b.map((v, i) => v / A[i][i]);
  }

  /** How big the flattened page should be: its edges' lengths, the long side at most maxSide */
  function size(corners, maxSide = 2000) {
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const [tl, tr, br, bl] = corners;
    let w = Math.max(d(tl, tr), d(bl, br)), h = Math.max(d(tl, bl), d(tr, br));
    const k = Math.min(1, maxSide / Math.max(w, h));
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  }

  /** The paper pulled square: corners in pixels of the source; returns RGBA (Uint8ClampedArray) of outW x outH */
  function warp(rgba, w, h, corners, outW, outH) {
    const H = homography(corners);
    if (!H) return null;
    const out = new Uint8ClampedArray(outW * outH * 4);
    for (let y = 0; y < outH; y++) {
      const fy = (y + 0.5) / outH;
      for (let x = 0; x < outW; x++) {
        const fx = (x + 0.5) / outW, z = H[6] * fx + H[7] * fy + 1;
        let sx = (H[0] * fx + H[1] * fy + H[2]) / z - 0.5, sy = (H[3] * fx + H[4] * fy + H[5]) / z - 0.5;
        sx = Math.max(0, Math.min(w - 1.001, sx)); sy = Math.max(0, Math.min(h - 1.001, sy));
        const x0 = sx | 0, y0 = sy | 0, ax = sx - x0, ay = sy - y0, i = (y0 * w + x0) * 4, o = (y * outW + x) * 4;
        for (let c = 0; c < 4; c++) {
          const top = rgba[i + c] * (1 - ax) + rgba[i + 4 + c] * ax, bot = rgba[i + w * 4 + c] * (1 - ax) + rgba[i + w * 4 + 4 + c] * ax;
          out[o + c] = top * (1 - ay) + bot * ay;
        }
      }
    }
    return out;
  }

  return { gray, otsu, hull, quad, order, area, detect, tracker, homography, size, warp };
});
