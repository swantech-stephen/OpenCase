// Compare two documents (issue #348): what changed between two versions of a contract, lease, policy or draft.
// Word-level diff (Myers) of the pages' text, ignoring line breaks, repeated page headers/footers and, if asked,
// punctuation and letter case. Each change carries the pages it's on in both documents, so it can be cited and
// saved as a fact. No AI needed. Pure: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DocCompare = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const MAX_TOKENS = 60000;

  /** Lines that repeat on most pages (headers, footers, Bates stamps with the number taken out) */
  function repeatedLines(pages) {
    if (pages.length < 3) return new Set();
    const key = l => l.trim().toLowerCase().replace(/\d+/g, "#");
    const count = new Map();
    pages.forEach(p => new Set(str(p.text).split(/\n/).map(key).filter(k => k.length > 2)).forEach(k => count.set(k, (count.get(k) || 0) + 1)));
    return new Set([...count].filter(([, n]) => n >= Math.max(3, pages.length * 0.6)).map(([k]) => k));
  }

  /** The words of the pages, each remembering its page; `cmp` is what's compared */
  function tokenize(pages, { ignoreCase = false, ignorePunctuation = false } = {}) {
    const drop = repeatedLines(pages);
    const out = [];
    for (const p of pages) {
      const lines = str(p.text).split(/\n/).filter(l => !drop.has(l.trim().toLowerCase().replace(/\d+/g, "#")));
      for (const word of lines.join(" ").split(/\s+/)) {
        if (!word) continue;
        let cmp = word.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-");
        if (ignorePunctuation) cmp = cmp.replace(/[^\p{L}\p{N}$%]+/gu, "");
        if (ignoreCase) cmp = cmp.toLowerCase();
        if (!cmp) continue;
        out.push({ word, cmp, page: p.page });
      }
    }
    return out;
  }

  // Myers keeps one band of the edit graph per edit step, so its memory grows with the square of the number of
  // edits: two unrelated 10,000-word documents would need gigabytes. Past this many edits a stretch is diffed
  // around anchor words instead (words found once in each side), and a stretch with no anchors is one replacement.
  const MAX_EDITS = 1500;

  /** Myers' diff of a[aLo..aHi) against b[bLo..bHi); null when it needs more than MAX_EDITS edits */
  function myers(a, aLo, aHi, b, bLo, bHi) {
    const n = aHi - aLo, m = bHi - bLo, max = n + m;
    const limit = Math.min(max, MAX_EDITS);
    const v = new Int32Array(2 * limit + 3);
    const off = limit + 1;
    const trace = [];
    let found = false;
    for (let d = 0; d <= limit && !found; d++) {
      trace.push(v.slice(off - d, off + d + 1));
      for (let k = -d; k <= d; k += 2) {
        let x = (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) ? v[off + k + 1] : v[off + k - 1] + 1;
        let y = x - k;
        while (x < n && y < m && a[aLo + x].cmp === b[bLo + y].cmp) { x++; y++; }
        v[off + k] = x;
        if (x >= n && y >= m) { found = true; break; }
      }
    }
    if (!found) return null;
    const ops = [];
    let x = n, y = m;
    for (let d = trace.length - 1; d >= 0; d--) {
      const vv = trace[d], at = kk => vv[kk + d], k = x - y;
      const prevK = (k === -d || (k !== d && at(k - 1) < at(k + 1))) ? k + 1 : k - 1;
      const px = d === 0 ? 0 : at(prevK), py = px - prevK;
      while (x > px && y > py) { x--; y--; ops.push(["=", aLo + x, bLo + y]); }
      if (d > 0) { if (x === px) { y--; ops.push(["+", aLo + x, bLo + y]); } else { x--; ops.push(["-", aLo + x, bLo + y]); } }
    }
    return ops.reverse();
  }

  /** Anchor words: found exactly once in each side, kept in an order that rises in both (longest such run) */
  function anchors(a, aLo, aHi, b, bLo, bHi) {
    const count = (arr, lo, hi) => { const c = new Map(); for (let i = lo; i < hi; i++) { const e = c.get(arr[i].cmp); c.set(arr[i].cmp, e ? { n: e.n + 1, i } : { n: 1, i }); } return c; };
    const ca = count(a, aLo, aHi), cb = count(b, bLo, bHi);
    const pairs = [];
    for (let i = aLo; i < aHi; i++) {
      const ea = ca.get(a[i].cmp), eb = cb.get(a[i].cmp);
      if (ea.n === 1 && eb && eb.n === 1) pairs.push([i, eb.i]);
    }
    // Longest increasing run of b positions (patience sorting)
    const tails = [], prev = new Array(pairs.length);
    pairs.forEach(([, j], p) => {
      let lo = 0, hi = tails.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (pairs[tails[mid]][1] < j) lo = mid + 1; else hi = mid; }
      prev[p] = lo ? tails[lo - 1] : -1;
      tails[lo] = p;
    });
    const out = [];
    for (let p = tails.length ? tails[tails.length - 1] : -1; p >= 0; p = prev[p]) out.push(pairs[p]);
    return out.reverse();
  }

  function diffRange(a, aLo, aHi, b, bLo, bHi, ops) {
    // The shared start needs no search (Myers would take it the same way)
    while (aLo < aHi && bLo < bHi && a[aLo].cmp === b[bLo].cmp) ops.push(["=", aLo++, bLo++]);
    if (aLo < aHi || bLo < bHi) {
      const fast = myers(a, aLo, aHi, b, bLo, bHi);
      if (fast) ops.push(...fast);
      else {
        const marks = anchors(a, aLo, aHi, b, bLo, bHi);
        if (!marks.length) {
          for (let i = aLo; i < aHi; i++) ops.push(["-", i, bLo]);
          for (let j = bLo; j < bHi; j++) ops.push(["+", aHi, j]);
        } else {
          let i0 = aLo, j0 = bLo;
          for (const [i, j] of marks) { diffRange(a, i0, i, b, j0, j, ops); ops.push(["=", i, j]); i0 = i + 1; j0 = j + 1; }
          diffRange(a, i0, aHi, b, j0, bHi, ops);
        }
      }
    }
  }

  /** The diff of the compared words: a list of ["=" | "-" | "+", aIndex, bIndex] */
  function diff(a, b) {
    const ops = [];
    diffRange(a, 0, a.length, b, 0, b.length, ops);
    return ops;
  }
  const pagesOf = toks => [...new Set(toks.map(t => t.page))];
  const text = toks => toks.map(t => t.word).join(" ");

  /**
   * Compares two lists of pages ({page, text}). Returns { hunks, stats } where each hunk is
   * { type: "same" | "removed" | "added" | "changed" | "moved", a: {text, pages}, b: {text, pages} }.
   */
  function compare(pagesA, pagesB, opts = {}) {
    const A = tokenize(pagesA, opts), B = tokenize(pagesB, opts);
    if (A.length > MAX_TOKENS || B.length > MAX_TOKENS) throw new Error(`Too long to compare at once (over ${MAX_TOKENS} words). Pick fewer pages.`);
    const ops = diff(A, B);
    const hunks = [];
    let cur = null;
    const flush = () => { if (cur) hunks.push(cur); cur = null; };
    for (const [op, i, j] of ops) {
      const kind = op === "=" ? "same" : "diff";
      if (!cur || cur.kind !== kind) { flush(); cur = { kind, a: [], b: [] }; }
      if (op !== "+") cur.a.push(A[i]);
      if (op !== "-") cur.b.push(B[j]);
    }
    flush();
    const key = toks => toks.map(t => t.cmp.toLowerCase().replace(/[^\p{L}\p{N}$%]+/gu, "")).join(" ");
    // A passage only added (or only removed) that turns up removed (or added) elsewhere is a move; keep it apart
    const pure = (h, side) => h.kind === "diff" && !h[side === "a" ? "b" : "a"].length && h[side].length >= 4;
    const hasPartner = h => (pure(h, "b") && hunks.some(o => o !== h && pure(o, "a") && key(o.a).includes(key(h.b))))
      || (pure(h, "a") && hunks.some(o => o !== h && pure(o, "b") && key(h.a).includes(key(o.b))));
    // Changes split by one or two unchanged words read better as one change ("Landlord pays water" → "Tenant pays all")
    for (let i = 1; i + 1 < hunks.length; i++) {
      const [p, m, n] = [hunks[i - 1], hunks[i], hunks[i + 1]];
      if (m.kind === "same" && p.kind === "diff" && n.kind === "diff" && m.a.length <= 2 && (p.a.length || n.a.length) && (p.b.length || n.b.length) && !hasPartner(p) && !hasPartner(n)) {
        hunks.splice(i - 1, 3, { kind: "diff", a: [...p.a, ...m.a, ...n.a], b: [...p.b, ...m.b, ...n.b] });
        i -= 1;
      }
    }
    // A passage removed in one place and added word for word in another was moved: split it out of the
    // removed run it sits in, so the rest of that run still shows as removed
    const split = [];
    const added = hunks.filter(h => h.kind === "diff" && !h.a.length && h.b.length >= 4);
    for (const h of hunks) {
      if (h.kind !== "diff" || h.b.length || h.a.length < 4) { split.push(h); continue; }
      let rest = h.a, done = false;
      for (const add of added) {
        if (add.movedFrom || done) continue;
        const want = key(add.b), len = add.b.length;
        for (let i = 0; i + len <= rest.length; i++) {
          if (key(rest.slice(i, i + len)) !== want) continue;
          if (i) split.push({ kind: "diff", a: rest.slice(0, i), b: [] });
          const moved = { kind: "diff", a: rest.slice(i, i + len), b: [], movedTo: add };
          add.movedFrom = moved;
          split.push(moved);
          rest = rest.slice(i + len);
          done = true;
          break;
        }
      }
      if (rest.length) split.push({ kind: "diff", a: rest, b: [] });
    }
    const CONTEXT = 6;
    const out = split.map((h, i) => {
      const type = h.kind === "same" ? "same" : (h.movedTo || h.movedFrom) ? "moved" : !h.a.length ? "added" : !h.b.length ? "removed" : "changed";
      const hunk = { type, a: { text: text(h.a), pages: pagesOf(h.a), words: h.a.length }, b: { text: text(h.b), pages: pagesOf(h.b), words: h.b.length } };
      if (h.kind !== "same") {
        const prev = split[i - 1], next = split[i + 1];
        if (prev && prev.kind === "same") { hunk.before = text(prev.a.slice(-CONTEXT)); hunk.beforeB = text(prev.b.slice(-CONTEXT)); }
        if (next && next.kind === "same") { hunk.after = text(next.a.slice(0, CONTEXT)); hunk.afterB = text(next.b.slice(0, CONTEXT)); }
      }
      if (h.movedTo) hunk.movedTo = pagesOf(h.movedTo.b);
      if (h.movedFrom) hunk.movedFrom = pagesOf(h.movedFrom.a);
      return hunk;
    });
    const stats = { added: 0, removed: 0, changed: 0, moved: 0, sameWords: 0, wordsA: A.length, wordsB: B.length };
    out.forEach(h => { if (h.type === "same") stats.sameWords += h.a.words; else if (h.type === "moved") stats.moved += 0.5; else stats[h.type]++; });
    stats.moved = Math.round(stats.moved);
    return { hunks: out, stats };
  }

  const pageCite = (label, pages) => pages.length ? `${label}, Pg ${pages.length > 1 ? `${pages[0]}-${pages[pages.length - 1]}` : pages[0]}` : label;
  const clip = (s, n = 300) => (s.length > n ? `${s.slice(0, n)}…` : s);

  /** A chronology fact for one change, citing both documents' pages */
  function toFact(hunk, labelA, labelB) {
    const aPages = hunk.a.pages.length ? hunk.a.pages : (hunk.movedFrom || []);
    const a = aPages.length ? `#[${pageCite(labelA, aPages)}]` : "";
    const bPages = hunk.b.pages.length ? hunk.b.pages : (hunk.movedTo || []);
    const b = bPages.length ? `#[${pageCite(labelB, bPages)}]` : "";
    const what = {
      changed: `${labelA} says "${clip(hunk.a.text)}" where ${labelB} says "${clip(hunk.b.text)}"`,
      removed: `"${clip(hunk.a.text)}" is in ${labelA} but not in ${labelB}`,
      added: `"${clip(hunk.b.text)}" is in ${labelB} but not in ${labelA}`,
      moved: `"${clip(hunk.a.text || hunk.b.text)}" is in a different place in ${labelB} than in ${labelA}`
    }[hunk.type] || "";
    return `${what}. ${[a, b].filter(Boolean).join(" ")}`.trim();
  }

  /** A short text summary for the agent: the changes with their pages, the unchanged text left out */
  function summary(result, labelA = "first", labelB = "second", max = 40) {
    // Two page ranges of one document share a label: keep both sides apart
    if (str(labelA) === str(labelB)) { labelA = `${labelA} (first)`; labelB = `${labelB} (second)`; }
    const changes = result.hunks.filter(h => h.type !== "same" && !(h.type === "moved" && !h.a.words));
    const s = result.stats;
    return {
      stats: s,
      changes: changes.slice(0, max).map(h => ({ type: h.type, [labelA]: h.a.words ? { pages: h.a.pages, text: clip(h.a.text, 600) } : null, [labelB]: h.b.words ? { pages: h.b.pages, text: clip(h.b.text, 600) } : null })),
      more: Math.max(0, changes.length - max)
    };
  }

  return { compare, tokenize, diff, repeatedLines, toFact, summary, pageCite, MAX_TOKENS };
});
