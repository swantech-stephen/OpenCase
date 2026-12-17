// Shared module: AIBench
// The AI test bench's results (dev tools/ai-eval.js, issue #309): for each AI feature, which tested model scored
// best. server.js reads eval-results/results.json and serves suggest()'s answer; AI settings shows it.
//
// Dual-format, no DOM code: require()d by server.js and tests, imported as a module in the browser (sets window.AIBench).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AIBench = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = (v) => String(v == null ? "" : v).trim();

  /**
   * { features: [{ feature, best: { provider, model, pct, perCall, at }, tried: [same, …] }], runs }
   * Each model's latest run of a feature counts; the best has the highest score, then the fastest calls.
   */
  function suggest(results) {
    const list = Array.isArray(results) ? results : [];
    const latest = new Map(); // feature → Map(provider|model → entry)
    for (const run of list) {
      if (!run || typeof run !== "object" || !run.features || typeof run.features !== "object") continue;
      const provider = str(run.provider) || "lmstudio";
      const model = str(run.model) || "(loaded model)";
      for (const [feature, f] of Object.entries(run.features)) {
        if (!f || !(Number(f.total) > 0)) continue;
        const entry = {
          provider, model, at: str(run.at),
          pct: Math.round((100 * Number(f.score || 0)) / Number(f.total)),
          perCall: Number(f.calls) > 0 ? Math.round((10 * Number(f.seconds || 0)) / Number(f.calls)) / 10 : null,
          badJson: Number(f.badJson || 0),
          // Of its replies, how many needed a safe fix and how many the app would ask again for (#556)
          fixedPct: Number(f.calls) > 0 && f.repaired != null ? Math.round((100 * Number(f.repaired || 0)) / Number(f.calls)) : null,
          retryPct: Number(f.calls) > 0 && f.mismatched != null ? Math.round((100 * Number(f.mismatched || 0)) / Number(f.calls)) : null,
          // How often its reading would be "Confirmed" against the right one (Second reading, #453), when measured
          agreePct: Number(f.checked) > 0 ? Math.round((100 * Number(f.agree || 0)) / Number(f.checked)) : null,
          // Agent tasks (#590): how many runs it finished on its own, and its AI requests per task
          finishedPct: Number(f.tasks) > 0 ? Math.round((100 * Number(f.finished || 0)) / Number(f.tasks)) : null,
          perTask: Number(f.tasks) > 0 && Number(f.calls) > 0 ? Math.round((10 * Number(f.calls)) / Number(f.tasks)) / 10 : null
        };
        if (!latest.has(feature)) latest.set(feature, new Map());
        const byModel = latest.get(feature);
        const key = `${provider}|${model}`;
        if (!byModel.has(key) || str(byModel.get(key).at) <= entry.at) byModel.set(key, entry);
      }
    }
    const rank = (a, b) => b.pct - a.pct || (a.perCall ?? Infinity) - (b.perCall ?? Infinity);
    const features = [...latest.entries()].map(([feature, byModel]) => {
      const tried = [...byModel.values()].sort(rank);
      return { feature, best: tried[0], tried };
    }).sort((a, b) => a.feature.localeCompare(b.feature));
    return { features, runs: list.length };
  }

  return { suggest };
});
