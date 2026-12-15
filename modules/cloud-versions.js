// Cloud version history (issue #130): which earlier cloud saves to keep. Pure logic shared by server.js and the tests.
//
//   CloudVersions.toKeep(rows, { keep, days, now })  ->  Set of the ids to keep
//
// rows are { id, savedAt } (savedAt as SQLite's "YYYY-MM-DD HH:MM:SS" in UTC, or ISO). Kept: the newest `keep`
// saves, and the newest save of each day for the last `days` days.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CloudVersions = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const DEFAULT_KEEP = 20;
  const DEFAULT_DAYS = 30;
  const DAY_MS = 24 * 60 * 60 * 1000;

  /** A saved-at time as milliseconds; SQLite's CURRENT_TIMESTAMP is UTC without a zone */
  function timeOf(savedAt) {
    const s = String(savedAt || "");
    const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? `${s.replace(" ", "T")}Z` : s;
    const t = Date.parse(iso);
    return Number.isFinite(t) ? t : 0;
  }

  function toKeep(rows, { keep = DEFAULT_KEEP, days = DEFAULT_DAYS, now = Date.now() } = {}) {
    const sorted = (Array.isArray(rows) ? rows : []).slice().sort((a, b) => timeOf(b.savedAt) - timeOf(a.savedAt) || b.id - a.id);
    const kept = new Set(sorted.slice(0, Math.max(0, keep)).map(r => r.id));
    const daysSeen = new Set();
    sorted.forEach(r => {
      const t = timeOf(r.savedAt);
      if (now - t > days * DAY_MS) return;
      const day = new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 10); // this computer's day
      if (daysSeen.has(day)) return;
      daysSeen.add(day);
      kept.add(r.id);
    });
    return kept;
  }

  return { DEFAULT_KEEP, DEFAULT_DAYS, timeOf, toKeep };
});
