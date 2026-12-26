// Shared module: ListOrder
// The order the chronology and the discovery lists are shown in, chosen per list: newest added first (the
// default, so what you just added is at the top under the add form), oldest added first, by date (the
// chronology) or by number (discovery). Only the display changes: the stored order, which numbers the
// requests in the documents SuperSuit generates, stays as it is.
//
// Dual-format, no DOM code: require()d in tests, imported as a module in the browser (sets window.ListOrder).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ListOrder = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const DEFAULT = "newest";
  const COMMON = [["newest", "Newest added first"], ["oldest", "Oldest added first"]];
  const MODES = {
    timeline: [...COMMON, ["date-desc", "Latest date first"], ["date-asc", "Earliest date first"]],
    discovery: [...COMMON, ["number-asc", "By number"], ["number-desc", "By number, highest first"]]
  };

  const modesFor = (listKey) => (listKey === "timeline" ? MODES.timeline : MODES.discovery);
  const valid = (listKey, mode) => (modesFor(listKey).some(([m]) => m === mode) ? mode : DEFAULT);
  /** True when the order is the stored one (or its reverse), so moving items up and down makes sense. */
  const manual = (mode) => mode === "newest" || mode === "oldest";

  /** A date written any common way ("2026-03-06", "March 6, 2026", "3/6/2026") as a number; NaN if none. */
  function dateValue(text) {
    const s = String(text == null ? "" : text).trim();
    if (!s) return NaN;
    const iso = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?/.exec(s);
    if (iso) return Date.UTC(+iso[1], +iso[2] - 1, +(iso[3] || 1));
    const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s);
    if (us) return Date.UTC(us[3].length === 2 ? 2000 + +us[3] : +us[3], +us[1] - 1, +us[2]);
    // "March 6, 2026" is read where the person is; the day it names is kept, like the forms above, so the same day
    // written two ways sorts as one day
    const d = new Date(s.replace(/(\d)(st|nd|rd|th)\b/g, "$1"));
    const t = Number.isNaN(d.getTime()) ? NaN : Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    return Number.isNaN(t) ? NaN : t;
  }

  /**
   * The indices to show, in display order. `indices` are positions in the stored list (already filtered);
   * `valueOf(index)` gives the date text (timeline) or number (discovery). Items with no date go last, and
   * ties keep the stored order.
   */
  function sort(indices, mode, valueOf) {
    const list = [...indices];
    if (mode === "oldest") return list;
    if (mode === "newest" || !valueOf) return list.reverse();
    const desc = /-desc$/.test(mode);
    const key = (i) => (mode.startsWith("date") ? dateValue(valueOf(i)) : Number(valueOf(i)));
    return list.map(i => ({ i, k: key(i) })).sort((a, b) => {
      const an = Number.isNaN(a.k), bn = Number.isNaN(b.k);
      if (an || bn) return an === bn ? a.i - b.i : an ? 1 : -1;
      return (desc ? b.k - a.k : a.k - b.k) || a.i - b.i;
    }).map(x => x.i);
  }

  return { DEFAULT, MODES, modesFor, valid, manual, dateValue, sort };
});
