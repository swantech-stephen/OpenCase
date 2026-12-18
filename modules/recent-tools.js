// Recently used tools: the menu items, situation tools and palette commands a person opened last, newest first, so
// the command palette and the Situations dialog can show them before everything else. Pure logic shared by the
// browser (window.RecentTools) and the tests; the browser keeps the list in localStorage (recent-tools-ui.js).
//
//   RecentTools.record(list, label)        -> new list with label first (no repeats, at most MAX)
//   RecentTools.order(items, list, key)    -> the items whose key is in the list, in its order, then the rest
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RecentTools = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const MAX = 8;
  const norm = s => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const keyOf = s => norm(s).toLowerCase();

  function clean(list) {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).map(norm).filter(s => s && s.length <= 200 && !seen.has(keyOf(s)) && seen.add(keyOf(s))).slice(0, MAX);
  }

  function record(list, label) {
    const l = norm(label);
    if (!l) return clean(list);
    return clean([l, ...clean(list).filter(x => keyOf(x) !== keyOf(l))]);
  }

  function order(items, list, key) {
    const get = typeof key === "function" ? key : x => x && x.label;
    const rank = new Map(clean(list).map((s, i) => [keyOf(s), i]));
    const first = [], rest = [];
    (Array.isArray(items) ? items : []).forEach(it => (rank.has(keyOf(get(it))) ? first : rest).push(it));
    first.sort((a, b) => rank.get(keyOf(get(a))) - rank.get(keyOf(get(b))));
    return { recent: first, rest };
  }

  return { MAX, record, order, clean };
});
