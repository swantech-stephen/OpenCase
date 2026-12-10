// Web Worker for the case board's slow work, so a big board doesn't freeze the page: arranging (the untangling
// tries thousands of swaps) and the 3D best angle and spread. Loaded by case-board-jobs.js with new Worker(); it is
// not imported in modules/index.js. Messages: { id, op, input } in; { id, progress } and then { id, result } or
// { id, error } out.
/* global importScripts, CaseBoardLayout, CaseBoard3D */
importScripts("./case-board-layout.js", "./case-board-3d.js");

self.onmessage = ev => {
  const { id, op, input } = ev.data || {};
  let last = -1;
  const progress = f => {
    const pct = Math.floor(f * 100);
    if (pct !== last) { last = pct; self.postMessage({ id, progress: f }); }
  };
  try {
    let result;
    if (op === "arrange") result = CaseBoardLayout.arrangeData(input, input.mode, progress);
    else if (op === "bestAngle") result = CaseBoard3D.bestAngle(input.pts, input.links, progress);
    else if (op === "spread3d") {
      const { pos } = CaseBoard3D.spreadOut(input.pts, input.links, { onProgress: f => progress(f * 0.7) });
      // The best angle for the spread cards, so the board turns to it in the same step
      const pts = input.pts.map(p => (pos[p.id] ? Object.assign({}, p, { x: pos[p.id].x + p.w / 2, y: pos[p.id].y + p.h / 2 }) : p));
      result = { pos, best: CaseBoard3D.bestAngle(pts, input.links, f => progress(0.7 + f * 0.3)) };
    } else throw new Error(`Unknown job "${op}"`);
    self.postMessage({ id, result });
  } catch (err) {
    self.postMessage({ id, error: err && err.message ? err.message : String(err) });
  }
};
