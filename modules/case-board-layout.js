// Automatic arrangements of the case board (issues #132, board layouts). Pure geometry, shared by the browser and
// the tests: it takes the board's cards and links (plus each card's measured size when the browser has one) and
// sets every card's x and y. Every layout ends with a pass that pushes overlapping cards apart, so nothing sits on
// top of anything else whatever the cards' real heights.
//
//   claims    a column per claim: the claim, its elements down the side, each element's evidence in a row beside it
//   flow      left to right: claims → elements → the evidence for them → what backs that evidence up, each column
//             ordered to keep links short and uncrossed; unconnected cards in a tidy grid below
//   mindmap   each claim at the centre of its own map, its elements around it, their evidence on an outer ring
//   spread    connected cards pulled together and everything else pushed apart (a force layout), for an overview
//   timeline  facts left to right by date, what each connects to beneath it
//   kind      a column per kind of card (claims, elements, facts by date, exhibits, discovery, notes)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseBoardLayout = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const LAYOUTS = [
    { id: "best", label: "Fewest crossings", help: "Tries each arrangement, untangles it, and keeps the one whose lines cross least" },
    { id: "claims", label: "By claim", help: "Each claim with its elements down the side and their evidence beside them" },
    { id: "flow", label: "Flow", help: "Claims → elements → evidence → what backs it up, left to right with few crossing lines" },
    { id: "mindmap", label: "Mind map", help: "Each claim in the middle of its own map, elements around it, evidence around them" },
    { id: "spread", label: "Spread out", help: "Connected cards drawn together, everything else spread apart" },
    { id: "timeline", label: "Timeline", help: "Facts left to right by date, with what each connects to beneath it" },
    { id: "kind", label: "By kind", help: "A column for each kind of card" }
  ];
  const IDS = LAYOUTS.map(l => l.id);

  const W = 230;          // a card's width
  const H = 120;          // a card's height when the browser hasn't measured it
  const GAP = 28;         // room between cards
  const COL_GAP = 110;    // room between columns, wide enough for a link's label
  const MARGIN = 40;
  const KIND_ORDER = ["count", "element", "event", "exhibit", "interrogatory", "request", "person", "note"];

  /**
   * Arrange `board` in place. `info` describes the cards: { rank(card) → number for a stable order (claim number,
   * element order, fact date, exhibit number), countOf(card) → the claim key an element belongs to, countKeys:
   * the claims in order }. `sizes` maps card id → { w, h } as measured; missing ones use W × H.
   */
  // `onProgress(fraction)` is told how far along it is (the untangling is the slow part on a big board)
  function arrange(board, mode, info = {}, sizes = {}, onProgress = null) {
    const layout = IDS.includes(mode) ? mode : "claims";
    const g = graph(board, info, sizes);
    if (!g.cards.length) return { board, layout, ...score(g) };
    const report = typeof onProgress === "function" ? onProgress : () => {};
    if (layout === "best") {
      // Every arrangement that keeps the claims readable, each untangled; the lowest score wins
      let best = null;
      ["flow", "claims", "mindmap", "spread"].forEach((id, i) => {
        g.report = f => report((i + f) / 4);
        runLayout(g, id);
        const sc = score(g);
        if (!best || sc.cost < best.sc.cost) best = { id, sc, at: g.cards.map(c => [c.x, c.y]) };
      });
      g.cards.forEach((c, i) => { c.x = best.at[i][0]; c.y = best.at[i][1]; });
      report(1);
      return { board, layout: best.id, ...best.sc };
    }
    g.report = report;
    runLayout(g, layout);
    report(1);
    return { board, layout, ...score(g) };
  }

  /**
   * The same from plain data that can be sent to a Web Worker: { board: { cards, links }, ranks: { id: n },
   * countOf: { id: countKey }, countKeys, sizes }. Returns { layout, crossings, throughCards, positions: { id: {x, y} } }.
   */
  function arrangeData(input, mode, onProgress) {
    const ranks = input.ranks || {}, countOf = input.countOf || {};
    const board = { cards: (input.board.cards || []).map(c => Object.assign({}, c)), links: input.board.links || [] };
    const info = { rank: c => (ranks[c.id] != null ? ranks[c.id] : NaN), countOf: c => countOf[c.id] || null, countKeys: input.countKeys || [] };
    const out = arrange(board, mode, info, input.sizes || {}, onProgress);
    const positions = {};
    board.cards.forEach(c => { positions[c.id] = { x: c.x, y: c.y }; });
    return { layout: out.layout, crossings: out.crossings, throughCards: out.throughCards, positions };
  }

  function runLayout(g, layout) {
    ({ claims, flow, mindmap, spread, timeline, kind })[layout](g);
    separate(g);
    untangle(g, SWAPPABLE[layout]);
    separate(g);
    normalise(g);
  }

  // Which cards may trade places when untangling, so each arrangement keeps its order: claims and elements stay
  // put in the column layouts and facts stay in date order on the timeline
  const SWAPPABLE = {
    claims: (a, b) => isEvidence(a) && isEvidence(b),
    flow: (a, b, g) => (a.type !== "count" && a.type !== "element" && isEvidence(b) && Math.abs(a.x - b.x) < 5) || (a.type === "element" && b.type === "element" && g.countOf(a) === g.countOf(b) && Math.abs(a.x - b.x) < 5),
    // only within one claim's map, so evidence never trades places across maps
    mindmap: (a, b, g) => g.mapOf && g.mapOf.get(a.id) != null && g.mapOf.get(a.id) === g.mapOf.get(b.id)
      && ((isEvidence(a) && isEvidence(b)) || (a.type === "element" && b.type === "element")),
    spread: () => true,
    timeline: (a, b) => a.type !== "event" && b.type !== "event",
    kind: () => false
  };

  // --- The graph every layout works on -----------------------------------------------------------------

  function graph(board, info, sizes) {
    const cards = board.cards.slice();
    const byId = new Map(cards.map(c => [c.id, c]));
    // Each card's size, worked out once (asked for millions of times while untangling)
    const sized = new Map(cards.map(c => {
      const s = sizes && sizes[c.id];
      return [c, { w: s && s.w > 0 ? s.w : W, h: s && s.h > 0 ? s.h : H }];
    }));
    const fallback = { w: W, h: H };
    const size = c => sized.get(c) || fallback;
    const adj = new Map(cards.map(c => [c.id, new Set()]));
    (board.links || []).forEach(l => {
      if (!byId.has(l.from) || !byId.has(l.to) || l.from === l.to) return;
      adj.get(l.from).add(l.to);
      adj.get(l.to).add(l.from);
    });
    const rank = c => {
      const r = info.rank ? info.rank(c) : 0;
      return Number.isFinite(r) ? r : 1e12;
    };
    // Ties go by the order cards were added (ids are random, so they would make the result differ run to run)
    const added = new Map(cards.map((c, i) => [c.id, i]));
    const order = (a, b) => KIND_ORDER.indexOf(a.type) - KIND_ORDER.indexOf(b.type) || rank(a) - rank(b) || added.get(a.id) - added.get(b.id);
    const neighbours = c => [...adj.get(c.id)].map(id => byId.get(id)).sort(order);
    const countOf = c => (info.countOf ? info.countOf(c) : null);
    return { cards, byId, size, adj, added, rank, order, neighbours, countOf, countKeys: info.countKeys || [] };
  }

  const isEvidence = c => c.type !== "count" && c.type !== "element";
  const put = (c, x, y) => { c.x = Math.round(x); c.y = Math.round(y); };

  /** Cards no layout placed: a grid by kind below everything else, starting at `top` */
  function gridRest(g, rest, top, left = MARGIN, perRow = 6) {
    let y = top;
    KIND_ORDER.forEach(type => {
      const row = rest.filter(c => c.type === type).sort(g.order);
      let x = left, rowH = 0, i = 0;
      row.forEach(c => {
        if (i && i % perRow === 0) { y += rowH + GAP; x = left; rowH = 0; }
        put(c, x, y);
        x += g.size(c).w + GAP;
        rowH = Math.max(rowH, g.size(c).h);
        i++;
      });
      if (row.length) y += rowH + GAP * 2;
    });
    return y;
  }

  const bottomOf = (g, cards) => cards.reduce((m, c) => Math.max(m, c.y + g.size(c).h), MARGIN);
  const rightOf = (g, cards) => cards.reduce((m, c) => Math.max(m, c.x + g.size(c).w), MARGIN);

  /** The claim cards in claim order, and each claim's element cards in order */
  function claimTree(g) {
    const countCards = g.cards.filter(c => c.type === "count").sort(g.order);
    const elementsOf = key => g.cards.filter(c => c.type === "element" && g.countOf(c) === key).sort(g.order);
    const keys = [...g.countKeys];
    countCards.forEach(c => { if (!keys.includes(c.key)) keys.push(c.key); });
    g.cards.filter(c => c.type === "element").forEach(c => { const k = g.countOf(c); if (k != null && !keys.includes(k)) keys.push(k); });
    return keys.map(key => ({ key, count: countCards.find(c => c.key === key) || null, elements: elementsOf(key) }))
      .filter(t => t.count || t.elements.length);
  }

  // --- claims ----------------------------------------------------------------------------------------------

  function claims(g) {
    const placed = new Set();
    let x = MARGIN;
    let bottom = MARGIN;
    claimTree(g).forEach(t => {
      let y = MARGIN;
      if (t.count) { put(t.count, x, y); placed.add(t.count.id); y += g.size(t.count).h + GAP * 1.5; }
      let right = x + W;
      t.elements.forEach(el => {
        put(el, x, y); placed.add(el.id);
        let px = x + g.size(el).w + COL_GAP;
        let rowH = g.size(el).h;
        g.neighbours(el).filter(n => isEvidence(n) && !placed.has(n.id)).forEach(n => {
          put(n, px, y); placed.add(n.id);
          px += g.size(n).w + COL_GAP;
          rowH = Math.max(rowH, g.size(n).h);
        });
        right = Math.max(right, px - COL_GAP);
        y += rowH + GAP * 1.5;
      });
      bottom = Math.max(bottom, y);
      x = right + COL_GAP;
    });
    gridRest(g, g.cards.filter(c => !placed.has(c.id)), bottom + GAP);
  }

  // --- flow ----------------------------------------------------------------------------------------------

  /**
   * Columns by distance from the claims: 0 claims, 1 elements, 2 what touches an element, 3 what touches those, …
   * Within each column cards follow the average position of their neighbours in the column before (two sweeps,
   * then back again), the usual way of keeping links short and uncrossed.
   */
  function flow(g) {
    const col = new Map();
    const roots = g.cards.filter(c => c.type === "count");
    g.cards.filter(c => c.type === "element").forEach(c => col.set(c.id, 1));
    roots.forEach(c => col.set(c.id, 0));
    // Breadth-first out from the elements (claims sit before them whatever links they have)
    let frontier = g.cards.filter(c => col.get(c.id) === 1);
    while (frontier.length) {
      const next = [];
      frontier.forEach(c => g.neighbours(c).forEach(n => {
        if (!col.has(n.id)) { col.set(n.id, Math.min(col.get(c.id) + 1, 6)); next.push(n); }
      }));
      frontier = next;
    }
    // Cards linked to each other but not to any claim: their own little flow, starting at column 2
    g.cards.filter(c => !col.has(c.id) && g.adj.get(c.id).size).sort(g.order).forEach(start => {
      if (col.has(start.id)) return;
      col.set(start.id, 2);
      let f = [start];
      while (f.length) {
        const next = [];
        f.forEach(c => g.neighbours(c).forEach(n => { if (!col.has(n.id)) { col.set(n.id, Math.min(col.get(c.id) + 1, 6)); next.push(n); } }));
        f = next;
      }
    });

    const columns = [];
    g.cards.forEach(c => { if (col.has(c.id)) (columns[col.get(c.id)] = columns[col.get(c.id)] || []).push(c); });
    for (let i = 0; i < columns.length; i++) columns[i] = (columns[i] || []).sort(g.order);
    // Elements follow their claim's order; claims follow theirs
    const pos = new Map();
    const index = () => columns.forEach(list => list.forEach((c, i) => pos.set(c.id, i)));
    index();
    const bary = (c, ci, dir) => {
      const ns = g.neighbours(c).filter(n => col.get(n.id) === ci + dir);
      if (c.type === "element") {
        const claim = g.cards.find(k => k.type === "count" && k.key === g.countOf(c));
        if (claim && dir === -1) return pos.get(claim.id) * 1000 + g.rank(c) / 1e6;
      }
      return ns.length ? ns.reduce((s, n) => s + pos.get(n.id), 0) / ns.length : pos.get(c.id);
    };
    for (let sweep = 0; sweep < 4; sweep++) {
      const down = sweep % 2 === 0;
      const range = down ? [...columns.keys()].slice(1) : [...columns.keys()].slice(0, -1).reverse();
      range.forEach(ci => {
        if (ci === 0 && down) return;
        const dir = down ? -1 : 1;
        const keyed = columns[ci].map(c => ({ c, k: bary(c, ci, dir) }));
        keyed.sort((a, b) => a.k - b.k || g.order(a.c, b.c));
        columns[ci] = keyed.map(x => x.c);
        index();
      });
    }

    // Place each column: a card aims at the middle of its neighbours in the column before, without overlapping
    let x = MARGIN;
    const centreY = c => c.y + g.size(c).h / 2;
    columns.forEach((list, ci) => {
      let y = MARGIN;
      const width = list.reduce((m, c) => Math.max(m, g.size(c).w), W);
      list.forEach(c => {
        const prev = g.neighbours(c).filter(n => col.get(n.id) === ci - 1);
        const want = ci > 0 && prev.length ? prev.reduce((s, n) => s + centreY(n), 0) / prev.length - g.size(c).h / 2 : y;
        put(c, x, Math.max(y, want));
        y = c.y + g.size(c).h + GAP;
      });
      if (list.length) x += width + COL_GAP;
    });
    // Claims sit at the middle of their elements
    columns[0] && columns[0].forEach(c => {
      const els = (columns[1] || []).filter(e => g.countOf(e) === c.key);
      if (els.length) {
        const mid = (els[0].y + els[els.length - 1].y + g.size(els[els.length - 1]).h) / 2;
        c.y = Math.round(Math.max(MARGIN, mid - g.size(c).h / 2));
      }
    });
    const placedCards = g.cards.filter(c => col.has(c.id));
    gridRest(g, g.cards.filter(c => !col.has(c.id)), bottomOf(g, placedCards) + GAP * 2);
  }

  // --- mindmap ---------------------------------------------------------------------------------------------

  function mindmap(g) {
    const placed = new Set();
    const maps = [];
    claimTree(g).forEach(t => {
      const centre = t.count || t.elements[0];
      const ring1 = t.elements.filter(e => e !== centre);
      const nodes = [{ c: centre, x: 0, y: 0 }];
      placed.add(centre.id);
      ring1.forEach(e => placed.add(e.id));
      const groups = ring1.map(el => {
        const kids = g.neighbours(el).filter(n => isEvidence(n) && !placed.has(n.id));
        kids.forEach(k => placed.add(k.id));
        return { el, kids };
      });
      // Each element gets a slice of the circle in proportion to how much hangs off it
      const weight = groups.map(gr => 1 + gr.kids.length);
      const total = weight.reduce((a, b) => a + b, 0) || 1;
      const maxKids = Math.max(0, ...groups.map(gr => gr.kids.length));
      const r1 = Math.max(260, ring1.length * 70);
      const r2 = r1 + 300 + Math.max(0, maxKids - 3) * 40;
      let angle = -Math.PI / 2 - (Math.PI * weight[0] || 0) / total;
      groups.forEach((gr, i) => {
        const span = (2 * Math.PI * weight[i]) / total;
        const mid = angle + span / 2;
        nodes.push({ c: gr.el, x: Math.cos(mid) * r1, y: Math.sin(mid) * r1 });
        gr.kids.forEach((k, j) => {
          const a = gr.kids.length === 1 ? mid : angle + span * ((j + 0.5) / gr.kids.length);
          const r = r2 + (j % 2) * 90;   // alternate rings so neighbours don't collide
          nodes.push({ c: k, x: Math.cos(a) * r, y: Math.sin(a) * r });
        });
        angle += span;
      });
      maps.push(nodes);
    });
    g.mapOf = new Map();
    maps.forEach((nodes, i) => nodes.forEach(p => g.mapOf.set(p.c.id, i)));
    // Lay the maps side by side, wrapping after three
    let ox = MARGIN, oy = MARGIN, rowBottom = MARGIN, n = 0;
    maps.forEach(nodes => {
      const minX = Math.min(...nodes.map(p => p.x - g.size(p.c).w / 2));
      const minY = Math.min(...nodes.map(p => p.y - g.size(p.c).h / 2));
      const maxX = Math.max(...nodes.map(p => p.x + g.size(p.c).w / 2));
      const maxY = Math.max(...nodes.map(p => p.y + g.size(p.c).h / 2));
      if (n && n % 3 === 0) { ox = MARGIN; oy = rowBottom + COL_GAP; }
      nodes.forEach(p => put(p.c, ox + (p.x - g.size(p.c).w / 2 - minX), oy + (p.y - g.size(p.c).h / 2 - minY)));
      ox += maxX - minX + COL_GAP * 1.5;
      rowBottom = Math.max(rowBottom, oy + maxY - minY);
      n++;
    });
    // Evidence linked only to other evidence orbits what it's linked to; the rest goes below
    const loose = g.cards.filter(c => !placed.has(c.id));
    const orbit = loose.filter(c => g.neighbours(c).some(nb => placed.has(nb.id)));
    orbit.forEach(c => {
      const anchor = g.neighbours(c).find(nb => placed.has(nb.id));
      const k = [...placed].filter(id => g.byId.get(id) && g.adj.get(anchor.id).has(id)).length;
      put(c, anchor.x + 60 + (k % 3) * 40, anchor.y + g.size(anchor).h + GAP + (k % 4) * 30);
      placed.add(c.id);
    });
    const rest = g.cards.filter(c => !placed.has(c.id));
    gridRest(g, rest, bottomOf(g, g.cards.filter(c => placed.has(c.id))) + COL_GAP);
  }

  // --- spread (force layout) -----------------------------------------------------------------------------

  /**
   * Linked cards pull towards each other, every card pushes every other away, and a weak pull keeps the whole thing
   * together. Deterministic: it starts from a circle in card order, so the same board always comes out the same.
   */
  function spread(g) {
    // Cards with no links take no part: they'd only drift off. They go in a grid below.
    const linked = g.cards.filter(c => g.adj.get(c.id).size).sort(g.order);
    if (!linked.length) { gridRest(g, g.cards, MARGIN); return; }
    // Each group of connected cards is laid out on its own, then the groups are packed in rows, biggest first,
    // so separate threads of the case sit side by side instead of drifting apart
    const seen = new Set();
    const groups = [];
    linked.forEach(start => {
      if (seen.has(start.id)) return;
      const group = [];
      const stack = [start];
      seen.add(start.id);
      while (stack.length) {
        const c = stack.pop();
        group.push(c);
        g.neighbours(c).forEach(n => { if (!seen.has(n.id)) { seen.add(n.id); stack.push(n); } });
      }
      groups.push(group.sort(g.order));
    });
    groups.sort((a, b) => b.length - a.length || g.order(a[0], b[0]));
    const boxes = groups.map(group => forceGroup(g, group));
    const total = boxes.reduce((s, b) => s + (b.w + COL_GAP) * (b.h + COL_GAP), 0);
    const rowWidth = Math.max(boxes[0].w, Math.sqrt(total) * 1.6);   // a little wider than tall, like a screen
    let x = MARGIN, y = MARGIN, rowH = 0;
    boxes.forEach(b => {
      if (x > MARGIN && x + b.w > MARGIN + rowWidth) { x = MARGIN; y += rowH + COL_GAP; rowH = 0; }
      b.cards.forEach(c => { c.x += x - b.x; c.y += y - b.y; });
      x += b.w + COL_GAP;
      rowH = Math.max(rowH, b.h);
    });
    const loose = g.cards.filter(c => !g.adj.get(c.id).size);
    if (loose.length) gridRest(g, loose, bottomOf(g, linked) + COL_GAP);
  }

  /**
   * One connected group by forces: linked cards pull towards each other, every card pushes every other away, and
   * a pull to the middle keeps it compact. Deterministic: it starts from a circle in card order. Returns its box.
   */
  function forceGroup(g, nodes) {
    const n = nodes.length;
    const ideal = 280;
    const ids = new Set(nodes.map(c => c.id));
    if (n === 1) { put(nodes[0], 0, 0); return box(g, nodes); }
    const R = Math.max(200, Math.sqrt(n) * 160);
    const p = new Map(nodes.map((c, i) => {
      const a = (2 * Math.PI * i) / n;
      return [c.id, { x: Math.cos(a) * R, y: Math.sin(a) * R, dx: 0, dy: 0 }];
    }));
    const links = [];
    nodes.forEach(c => g.adj.get(c.id).forEach(o => { if (ids.has(o) && g.added.get(c.id) < g.added.get(o)) links.push([c.id, o]); }));
    let temp = R / 2;
    const ITER = n > 150 ? 160 : 300;
    for (let it = 0; it < ITER; it++) {
      for (const q of p.values()) { q.dx = 0; q.dy = 0; }
      for (let i = 0; i < n; i++) {
        const a = p.get(nodes[i].id);
        for (let j = i + 1; j < n; j++) {
          const b = p.get(nodes[j].id);
          let dx = a.x - b.x, dy = (a.y - b.y) * 1.4;      // cards are wider than tall: push harder up and down
          let d2 = dx * dx + dy * dy;
          if (d2 < 1) { dx = (i - j) || 1; dy = 1; d2 = dx * dx + dy * dy; }
          const f = (ideal * ideal) / d2;
          a.dx += dx * f; a.dy += dy * f; b.dx -= dx * f; b.dy -= dy * f;
        }
      }
      links.forEach(([u, v]) => {
        const a = p.get(u), b = p.get(v);
        const dx = a.x - b.x, dy = a.y - b.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const f = d / ideal;
        a.dx -= dx * f; a.dy -= dy * f; b.dx += dx * f; b.dy += dy * f;
      });
      for (const q of p.values()) {
        q.dx -= q.x * 0.15; q.dy -= q.y * 0.15;              // a pull to the middle
        const d = Math.sqrt(q.dx * q.dx + q.dy * q.dy) || 1;
        const step = Math.min(d, temp);
        q.x += (q.dx / d) * step; q.y += (q.dy / d) * step;
      }
      temp *= 0.975;
    }
    // Scale so a typical link is about the ideal length (the forces leave it too loose or too tight)
    const lengths = links.map(([u, v]) => Math.hypot(p.get(u).x - p.get(v).x, p.get(u).y - p.get(v).y)).sort((a, b) => a - b);
    const median = lengths[Math.floor(lengths.length / 2)] || ideal;
    const k = Math.min(1.5, Math.max(0.4, ideal / median));
    nodes.forEach(c => { const q = p.get(c.id); put(c, q.x * k - g.size(c).w / 2, q.y * k - g.size(c).h / 2); });
    // Untangle and un-overlap the group on its own before it's packed with the others
    const sub = { ...g, cards: nodes, links: null };
    separate(sub);
    return box(g, nodes);
  }

  const box = (g, cards) => {
    const x = Math.min(...cards.map(c => c.x)), y = Math.min(...cards.map(c => c.y));
    const r = Math.max(...cards.map(c => c.x + g.size(c).w)), b = Math.max(...cards.map(c => c.y + g.size(c).h));
    return { cards, x, y, w: r - x, h: b - y };
  };

  // --- timeline ------------------------------------------------------------------------------------------

  function timeline(g) {
    const placed = new Set();
    const facts = g.cards.filter(c => c.type === "event").sort((a, b) => g.rank(a) - g.rank(b));
    let x = MARGIN;
    let bottom = MARGIN;
    const top = MARGIN;
    facts.forEach(f => {
      put(f, x, top); placed.add(f.id);
      let y = top + g.size(f).h + GAP * 2;
      g.neighbours(f).filter(n => !placed.has(n.id)).forEach(n => {
        put(n, x, y); placed.add(n.id);
        y += g.size(n).h + GAP;
      });
      bottom = Math.max(bottom, y);
      x += Math.max(W, g.size(f).w) + GAP * 1.5;
    });
    gridRest(g, g.cards.filter(c => !placed.has(c.id)), bottom + GAP);
  }

  // --- kind ----------------------------------------------------------------------------------------------

  function kind(g) {
    let x = MARGIN;
    const columns = [["count"], ["element"], ["event"], ["exhibit"], ["interrogatory", "request"], ["person"], ["note"]];
    columns.forEach(types => {
      const list = g.cards.filter(c => types.includes(c.type)).sort(g.order);
      if (!list.length) return;
      let y = MARGIN;
      let width = W;
      list.forEach(c => { put(c, x, y); y += g.size(c).h + GAP; width = Math.max(width, g.size(c).w); });
      x += width + COL_GAP;
    });
  }

  // --- Crossing lines --------------------------------------------------------------------------------------

  const centre = (g, c) => ({ x: c.x + g.size(c).w / 2, y: c.y + g.size(c).h / 2 });
  const linksOf = g => {
    if (!g.links) {
      g.links = [];
      g.cards.forEach(c => g.adj.get(c.id).forEach(o => { if (g.added.get(c.id) < g.added.get(o)) g.links.push([c, g.byId.get(o)]); }));
      g.linksAt = new Map(g.cards.map(c => [c.id, []]));
      g.links.forEach(l => { g.linksAt.get(l[0].id).push(l); g.linksAt.get(l[1].id).push(l); });
      g.linkIndex = new Map(g.links.map((l, i) => [l, i]));
    }
    return g.links;
  };

  const orient = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  /** Two straight links cross (links sharing a card don't count) */
  function cross(g, l1, l2) {
    if (l1[0] === l2[0] || l1[0] === l2[1] || l1[1] === l2[0] || l1[1] === l2[1]) return false;
    // Plain numbers rather than point objects: this runs millions of times on a big board
    const s1 = g.size(l1[0]), s2 = g.size(l1[1]), s3 = g.size(l2[0]), s4 = g.size(l2[1]);
    const x1 = l1[0].x + s1.w / 2, y1 = l1[0].y + s1.h / 2, x2 = l1[1].x + s2.w / 2, y2 = l1[1].y + s2.h / 2;
    const x3 = l2[0].x + s3.w / 2, y3 = l2[0].y + s3.h / 2, x4 = l2[1].x + s4.w / 2, y4 = l2[1].y + s4.h / 2;
    // Links whose boxes don't meet can't cross (most pairs on a big board)
    if (Math.max(x1, x2) < Math.min(x3, x4) || Math.max(x3, x4) < Math.min(x1, x2) ||
        Math.max(y1, y2) < Math.min(y3, y4) || Math.max(y3, y4) < Math.min(y1, y2)) return false;
    const o = (ax, ay, bx, by, cx, cy) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
    return o(x1, y1, x2, y2, x3, y3) * o(x1, y1, x2, y2, x4, y4) < 0 && o(x3, y3, x4, y4, x1, y1) * o(x3, y3, x4, y4, x2, y2) < 0;
  }

  /** A link runs behind a card that isn't one of its ends (the card is shrunk a little, so grazing doesn't count) */
  function through(g, l, c) {
    if (l[0] === c || l[1] === c) return false;
    const sp = g.size(l[0]), sq = g.size(l[1]);
    const p = { x: l[0].x + sp.w / 2, y: l[0].y + sp.h / 2 }, q = { x: l[1].x + sq.w / 2, y: l[1].y + sq.h / 2 };
    const s = g.size(c), pad = 8;
    const x1 = c.x + pad, y1 = c.y + pad, x2 = c.x + s.w - pad, y2 = c.y + s.h - pad;
    if (Math.max(p.x, q.x) < x1 || Math.min(p.x, q.x) > x2 || Math.max(p.y, q.y) < y1 || Math.min(p.y, q.y) > y2) return false;
    let t0 = 0, t1 = 1;
    const dx = q.x - p.x, dy = q.y - p.y;
    for (const [pp, qq] of [[-dx, p.x - x1], [dx, x2 - p.x], [-dy, p.y - y1], [dy, y2 - p.y]]) {
      if (pp === 0) { if (qq < 0) return false; continue; }
      const r = qq / pp;
      if (pp < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
    return t0 < t1;
  }

  const len = (g, l) => { const a = centre(g, l[0]), b = centre(g, l[1]); return Math.hypot(a.x - b.x, a.y - b.y); };
  // A crossing is the worst; a line hidden behind a card nearly as bad; length only breaks ties
  const COST = { crossing: 100, through: 70, length: 1 / 400 };

  /** How tangled the board is: { crossings, throughCards, cost } */
  function score(g) {
    const links = linksOf(g);
    let crossings = 0, throughCards = 0, length = 0;
    for (let i = 0; i < links.length; i++) {
      for (let j = i + 1; j < links.length; j++) if (cross(g, links[i], links[j])) crossings++;
      g.cards.forEach(c => { if (through(g, links[i], c)) throughCards++; });
      length += len(g, links[i]);
    }
    return { crossings, throughCards, cost: crossings * COST.crossing + throughCards * COST.through + length * COST.length };
  }

  /** The part of the score that changes when the cards in `set` move */
  function localCost(g, set) {
    const links = linksOf(g);
    const touched = new Set();
    set.forEach(c => g.linksAt.get(c.id).forEach(l => touched.add(l)));
    let cost = 0;
    touched.forEach(l => {
      const li = g.linkIndex.get(l);
      links.forEach(o => { if (o !== l && (!touched.has(o) || g.linkIndex.get(o) < li) && cross(g, l, o)) cost += COST.crossing; });
      g.cards.forEach(c => { if (through(g, l, c)) cost += COST.through; });
      cost += len(g, l) * COST.length;
    });
    // Other links now running behind the moved cards
    links.forEach(l => { if (!touched.has(l)) set.forEach(c => { if (through(g, l, c)) cost += COST.through; }); });
    return cost;
  }

  /**
   * Untangling: try trading the places of two cards (those `may` allows) and keep each trade that lowers the
   * score, a few rounds, until nothing helps. Cards trade their centres, so differently sized cards stay aligned.
   */
  function untangle(g, may) {
    if (!may) return;
    const links = linksOf(g);
    if (!links.length) return;
    const movable = g.cards.filter(c => g.linksAt.get(c.id).length);
    // Pair checks allowed: each costs about (links at both cards) × (links + cards), so a big board gets fewer
    // checks and still arranges in a few seconds
    const perCheck = 2 * ((4 * links.length) / Math.max(1, movable.length)) * (links.length + g.cards.length) + 2 * links.length;
    const budget = Math.max(1500, Math.min(400000, Math.round(3e7 / perCheck)));
    let checks = 0;
    for (let round = 0; round < 6; round++) {
      let improved = false;
      for (let i = 0; i < movable.length; i++) {
        if (g.report) g.report(Math.min(0.99, Math.max((round + i / movable.length) / 6, checks / budget)));
        for (let j = i + 1; j < movable.length; j++) {
          const a = movable[i], b = movable[j];
          if (!may(a, b, g) || ++checks > budget) continue;
          const before = localCost(g, [a, b]);
          const ca = centre(g, a), cb = centre(g, b);
          const swap = () => {
            const ax = cb.x - g.size(a).w / 2, ay = cb.y - g.size(a).h / 2;
            const bx = ca.x - g.size(b).w / 2, by = ca.y - g.size(b).h / 2;
            a.x = ax; a.y = ay; b.x = bx; b.y = by;
          };
          const ax0 = a.x, ay0 = a.y, bx0 = b.x, by0 = b.y;
          swap();
          if (localCost(g, [a, b]) < before - 0.01) improved = true;
          else { a.x = ax0; a.y = ay0; b.x = bx0; b.y = by0; }
        }
      }
      if (!improved || checks > budget) break;
    }
  }

  // --- Clean-up passes -------------------------------------------------------------------------------------

  /**
   * Pushes overlapping cards apart along the shorter way out, a few rounds, so no card covers another whatever
   * the layout guessed about heights.
   */
  function separate(g) {
    const cards = g.cards;
    for (let round = 0; round < 60; round++) {
      let moved = false;
      for (let i = 0; i < cards.length; i++) {
        for (let j = i + 1; j < cards.length; j++) {
          const a = cards[i], b = cards[j];
          const sa = g.size(a), sb = g.size(b);
          const ox = Math.min(a.x + sa.w + GAP / 2, b.x + sb.w + GAP / 2) - Math.max(a.x, b.x);
          const oy = Math.min(a.y + sa.h + GAP / 2, b.y + sb.h + GAP / 2) - Math.max(a.y, b.y);
          if (ox <= 0 || oy <= 0) continue;
          moved = true;
          if (ox < oy) {
            const push = Math.ceil(ox / 2);
            if (a.x <= b.x) { a.x -= push; b.x += push; } else { a.x += push; b.x -= push; }
          } else {
            const push = Math.ceil(oy / 2);
            if (a.y <= b.y) { a.y -= push; b.y += push; } else { a.y += push; b.y -= push; }
          }
        }
      }
      if (!moved) break;
    }
  }

  /** Moves the whole arrangement so its top-left card sits at the margin */
  function normalise(g) {
    const minX = Math.min(...g.cards.map(c => c.x));
    const minY = Math.min(...g.cards.map(c => c.y));
    g.cards.forEach(c => { c.x = Math.round(c.x - minX + MARGIN); c.y = Math.round(c.y - minY + MARGIN); });
  }

  /** True when no two cards overlap (for the tests) */
  function overlaps(board, sizes = {}) {
    const g = graph(board, {}, sizes);
    const out = [];
    for (let i = 0; i < g.cards.length; i++) {
      for (let j = i + 1; j < g.cards.length; j++) {
        const a = g.cards[i], b = g.cards[j], sa = g.size(a), sb = g.size(b);
        if (a.x < b.x + sb.w && b.x < a.x + sa.w && a.y < b.y + sb.h && b.y < a.y + sa.h) out.push([a.id, b.id]);
      }
    }
    return out;
  }

  /** How tangled a board is as it stands: { crossings, throughCards, cost } */
  function measure(board, sizes = {}) {
    return score(graph(board, {}, sizes));
  }

  return { LAYOUTS, IDS, arrange, arrangeData, overlaps, measure };
});
