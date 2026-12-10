// The case board in 3D: the third axis (depth) comes from what a card is, when it happened, or how connected it is,
// so lines that cross on the flat board can pass in front of or behind each other. Pure math shared by the browser
// (case-board-3d-view.js) and the tests: depth for each card, rotation and perspective, crossing counts, the angle with
// the fewest crossings, and a spread that moves cards apart sideways while keeping each one's depth.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseBoard3D = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const AXES = [
    { id: "kind", label: "By kind", help: "Exhibits in front, then facts, discovery and people, then elements, with claims at the back" },
    { id: "date", label: "By date", help: "Latest in front, earliest at the back; cards without a date sit with what they connect to" },
    { id: "links", label: "By connections", help: "Loose ends in front, the most connected cards at the back" }
  ];
  const KIND_LAYER = { count: 0, element: 1, event: 2, interrogatory: 2, request: 2, person: 2, note: 2.5, exhibit: 3 };
  const LAYER = 320;   // depth between layers, in board pixels
  const DEFAULT = { on: false, axis: "kind", rotX: 18, rotY: -28, pos: {} };

  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  // The 3D settings kept on the board (board.three), filled in with defaults
  // (fixed up in place, so a reference to it stays good)
  function settingsOf(board) {
    if (!board.three || typeof board.three !== "object") board.three = {};
    const t = board.three;
    t.on = Boolean(t.on);
    if (!AXES.some(a => a.id === t.axis)) t.axis = DEFAULT.axis;
    t.rotX = Math.max(-80, Math.min(80, num(t.rotX, DEFAULT.rotX)));
    t.rotY = ((num(t.rotY, DEFAULT.rotY) % 360) + 540) % 360 - 180;
    if (!t.pos || typeof t.pos !== "object" || Array.isArray(t.pos)) t.pos = {};
    return t;
  }

  const neighbours = (cards, links) => {
    const ids = new Set(cards.map(c => c.id));
    const n = new Map(cards.map(c => [c.id, []]));
    links.forEach(l => { if (ids.has(l.from) && ids.has(l.to) && l.from !== l.to) { n.get(l.from).push(l.to); n.get(l.to).push(l.from); } });
    return n;
  };

  /**
   * Depth (z, board pixels, 0 = front) for each card. `dateOf(card)` gives a time in ms or NaN (axis "date").
   * Returns a Map id → z.
   */
  // Each axis is worked out front-to-back as claims / earliest / most connected first, then turned around so those
  // sit at the back and the evidence, the latest and the loose ends come forward
  function depths(cards, links, axis = "kind", opts = {}) {
    const z = rawDepths(cards, links, axis, opts);
    const max = Math.max(0, ...z.values());
    z.forEach((v, id) => z.set(id, max - v));
    return z;
  }
  function rawDepths(cards, links, axis, { dateOf = () => NaN } = {}) {
    const z = new Map();
    if (!cards.length) return z;
    const nb = neighbours(cards, links);
    if (axis === "links") {
      const deg = cards.map(c => nb.get(c.id).length);
      const levels = [...new Set(deg)].sort((a, b) => b - a);   // most connected first
      cards.forEach((c, i) => z.set(c.id, levels.indexOf(deg[i]) * LAYER * (levels.length > 4 ? 4 / levels.length : 1)));
      return z;
    }
    if (axis === "date") {
      const t = new Map();
      cards.forEach(c => { const v = Number(dateOf(c)); if (Number.isFinite(v)) t.set(c.id, v); });
      // Undated cards take the average date of the dated cards they connect to, out to two steps
      for (let pass = 0; pass < 2; pass++) {
        const add = [];
        cards.forEach(c => {
          if (t.has(c.id)) return;
          const near = nb.get(c.id).filter(id => t.has(id)).map(id => t.get(id));
          if (near.length) add.push([c.id, near.reduce((a, b) => a + b, 0) / near.length]);
        });
        add.forEach(([id, v]) => t.set(id, v));
      }
      const vals = [...t.values()];
      const lo = vals.length ? Math.min(...vals) : 0, hi = vals.length ? Math.max(...vals) : 0;
      const span = LAYER * 4;
      // A card with no date at all goes before the earliest, so it ends up at the back
      cards.forEach(c => z.set(c.id, t.has(c.id) ? LAYER + (hi > lo ? ((t.get(c.id) - lo) / (hi - lo)) * span : span / 2) : 0));
      return z;
    }
    cards.forEach(c => z.set(c.id, (KIND_LAYER[c.type] != null ? KIND_LAYER[c.type] : 2) * LAYER));
    return z;
  }

  /**
   * A camera turning the board about its centre: rotY turns it left and right, rotX tips it towards you or away.
   * `project({x, y, z})` gives the point on screen (board pixels) with its scale (perspective) and depth after turning.
   */
  function camera({ rotX = 0, rotY = 0, center = { x: 0, y: 0, z: 0 }, distance = 1800 } = {}) {
    const ax = (rotX * Math.PI) / 180, ay = (rotY * Math.PI) / 180;
    const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay);
    return {
      project(p) {
        const x = p.x - center.x, y = p.y - center.y, z = p.z - center.z;
        const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;           // turn about the vertical axis
        const y2 = y * cx - z1 * sx, z2 = y * sx + z1 * cx;          // tip about the horizontal axis
        const s = distance / Math.max(distance * 0.15, distance + z2);
        return { x: center.x + x1 * s, y: center.y + y2 * s, s, depth: z2 };
      }
    };
  }

  // Where every card is in 3D: its board position (or its spread position) across, its depth back
  function points(cards, sizes, zOf, pos = {}) {
    return cards.map(c => {
      const s = sizes[c.id] || { w: 240, h: 120 };
      const p = pos[c.id] || { x: c.x, y: c.y };
      return { id: c.id, x: p.x + s.w / 2, y: p.y + s.h / 2, z: zOf.get(c.id) || 0, w: s.w, h: s.h };
    });
  }

  function centerOf(pts) {
    if (!pts.length) return { x: 0, y: 0, z: 0 };
    const r = k => (Math.min(...pts.map(p => p[k])) + Math.max(...pts.map(p => p[k]))) / 2;
    return { x: r("x"), y: r("y"), z: r("z") };
  }

  // Projects every point: Map id → { x, y, s, depth, w, h } (x, y the centre on screen)
  function projectAll(pts, { rotX, rotY, distance } = {}) {
    const center = centerOf(pts);
    const cam = camera({ rotX, rotY, center, distance: distance || Math.max(1800, spread(pts) * 1.6) });
    return new Map(pts.map(p => [p.id, Object.assign(cam.project(p), { w: p.w * 1, h: p.h * 1 })]));
  }
  function spread(pts) {
    if (!pts.length) return 0;
    const w = Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x));
    const h = Math.max(...pts.map(p => p.y)) - Math.min(...pts.map(p => p.y));
    const d = Math.max(...pts.map(p => p.z)) - Math.min(...pts.map(p => p.z));
    return Math.max(w, h, d);
  }

  // How many pairs of links cross on screen (links sharing a card don't count)
  function crossings(proj, links) {
    const segs = links.filter(l => proj.has(l.from) && proj.has(l.to) && l.from !== l.to)
      .map(l => ({ a: proj.get(l.from), b: proj.get(l.to), ends: [l.from, l.to] }));
    const side = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
    let n = 0;
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        const s = segs[i], t = segs[j];
        if (s.ends.some(e => t.ends.includes(e))) continue;
        if (side(s.a, s.b, t.a) * side(s.a, s.b, t.b) < 0 && side(t.a, t.b, s.a) * side(t.a, t.b, s.b) < 0) n++;
      }
    }
    return n;
  }

  // How many pairs of cards cover a good part of each other on screen
  function overlaps(proj) {
    const b = [...proj.values()].map(p => ({ x: p.x - (p.w * p.s) / 2, y: p.y - (p.h * p.s) / 2, w: p.w * p.s, h: p.h * p.s }));
    let n = 0;
    for (let i = 0; i < b.length; i++) {
      for (let j = i + 1; j < b.length; j++) {
        const ox = Math.min(b[i].x + b[i].w, b[j].x + b[j].w) - Math.max(b[i].x, b[j].x);
        const oy = Math.min(b[i].y + b[i].h, b[j].y + b[j].h) - Math.max(b[i].y, b[j].y);
        if (ox > 0 && oy > 0 && ox * oy > 0.3 * Math.min(b[i].w * b[i].h, b[j].w * b[j].h)) n++;
      }
    }
    return n;
  }

  // The turn with the fewest crossings and cards covering each other, preferring angles close to a gentle default
  function bestAngle(pts, links, onProgress) {
    let best = null;
    for (let rotY = -70; rotY <= 70; rotY += 10) {
      if (onProgress) onProgress((rotY + 70) / 150);
      for (let rotX = -50; rotX <= 50; rotX += 10) {
        const proj = projectAll(pts, { rotX, rotY });
        const n = crossings(proj, links);
        const cost = n + overlaps(proj) * 0.5 + (Math.abs(rotX) + Math.abs(rotY)) / 400;
        if (!best || cost < best.cost) best = { rotX, rotY, crossings: n, cost };
      }
    }
    return best ? { rotX: best.rotX, rotY: best.rotY, crossings: best.crossings } : { rotX: DEFAULT.rotX, rotY: DEFAULT.rotY, crossings: 0 };
  }

  /**
   * Moves cards apart across (x, y) with their depth fixed: connected cards pull together, every card pushes the
   * others away by their distance in 3D, so cards at different depths can share a spot on the flat board.
   * Returns { pos: { id: { x, y } } } as top-left corners, centred where the cards were.
   */
  function spreadOut(pts, links, { iterations = 220, onProgress = null } = {}) {
    const n = pts.length;
    if (!n) return { pos: {} };
    const idx = new Map(pts.map((p, i) => [p.id, i]));
    const x = pts.map(p => p.x), y = pts.map(p => p.y), z = pts.map(p => p.z);
    const k = 420;   // a comfortable distance between connected cards
    const edges = links.filter(l => idx.has(l.from) && idx.has(l.to) && l.from !== l.to).map(l => [idx.get(l.from), idx.get(l.to)]);
    const cx0 = x.reduce((a, b) => a + b, 0) / n, cy0 = y.reduce((a, b) => a + b, 0) / n;
    let temp = k;
    for (let it = 0; it < iterations; it++) {
      if (onProgress && it % 10 === 0) onProgress((it / iterations) * 0.9);
      const fx = new Float64Array(n), fy = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          let dx = x[i] - x[j], dy = y[i] - y[j];
          if (!dx && !dy) { dx = (i - j) * 0.1; dy = 0.1; }
          const dz = z[i] - z[j];
          const d2 = dx * dx + dy * dy + dz * dz;
          const flat = Math.sqrt(dx * dx + dy * dy) || 0.01;
          const f = (k * k) / Math.max(d2, 1);   // push apart, weaker for cards far apart in depth
          fx[i] += (dx / flat) * f; fy[i] += (dy / flat) * f;
          fx[j] -= (dx / flat) * f; fy[j] -= (dy / flat) * f;
        }
      }
      edges.forEach(([i, j]) => {
        const dx = x[i] - x[j], dy = y[i] - y[j];
        const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
        const f = (d * d) / k / d;   // pull together
        fx[i] -= dx * f; fy[i] -= dy * f;
        fx[j] += dx * f; fy[j] += dy * f;
      });
      for (let i = 0; i < n; i++) {
        const m = Math.hypot(fx[i], fy[i]) || 1;
        const step = Math.min(m, temp);
        x[i] += (fx[i] / m) * step; y[i] += (fy[i] / m) * step;
      }
      temp = Math.max(2, temp * 0.97);
    }
    // Then cards at about the same depth are pushed apart until they no longer cover each other
    const gap = 40;
    for (let it = 0; it < 120; it++) {
      let moved = false;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          if (Math.abs(z[i] - z[j]) >= LAYER / 2) continue;
          const ox = (pts[i].w + pts[j].w) / 2 + gap - Math.abs(x[i] - x[j]);
          const oy = (pts[i].h + pts[j].h) / 2 + gap - Math.abs(y[i] - y[j]);
          if (ox <= 0 || oy <= 0) continue;
          moved = true;
          if (ox < oy) { const d = (ox / 2) * (x[i] < x[j] || (x[i] === x[j] && i < j) ? -1 : 1); x[i] += d; x[j] -= d; }
          else { const d = (oy / 2) * (y[i] < y[j] || (y[i] === y[j] && i < j) ? -1 : 1); y[i] += d; y[j] -= d; }
        }
      }
      if (!moved) break;
    }
    const cx1 = x.reduce((a, b) => a + b, 0) / n, cy1 = y.reduce((a, b) => a + b, 0) / n;
    const pos = {};
    pts.forEach((p, i) => { pos[p.id] = { x: Math.round(x[i] - cx1 + cx0 - p.w / 2), y: Math.round(y[i] - cy1 + cy0 - p.h / 2) }; });
    return { pos };
  }

  return { AXES, KIND_LAYER, LAYER, DEFAULT, settingsOf, depths, camera, points, projectAll, crossings, overlaps, bestAngle, spreadOut };
});
