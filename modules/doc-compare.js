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

  /** Myers' diff on the compared words: a list of ["=" | "-" | "+", aIndex, bIndex] */
  function diff(a, b) {
    const n = a.length, m = b.length, max = n + m;
    const v = new Int32Array(2 * max + 2);
    const trace = [];
    let found = false;
    for (let d = 0; d <= max && !found; d++) {
      trace.push(v.slice());
      for (let k = -d; k <= d; k += 2) {
        let x = (k === -d || (k !== d && v[max + k - 1] < v[max + k + 1])) ? v[max + k + 1] : v[max + k - 1] + 1;
        let y = x - k;
        while (x < n && y < m && a[x].cmp === b[y].cmp) { x++; y++; }
        v[max + k] = x;
        if (x >= n && y >= m) { found = true; break; }
      }
    }
    const ops = [];
    let x = n, y = m;
    for (let d = trace.length - 1; d >= 0; d--) {
      const vv = trace[d], k = x - y;
      const prevK = (k === -d || (k !== d && vv[max + k - 1] < vv[max + k + 1])) ? k + 1 : k - 1;
      const px = d === 0 ? 0 : vv[max + prevK], py = px - prevK;
      while (x > px && y > py) { x--; y--; ops.push(["=", x, y]); }
      if (d > 0) { if (x === px) { y--; ops.push(["+", x, y]); } else { x--; ops.push(["-", x, y]); } }
    }
    return ops.reverse();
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
