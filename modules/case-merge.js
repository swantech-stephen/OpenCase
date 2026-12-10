// Three-way merge of two copies of a case (issue #201): what you changed and what someone else saved since the
// copy you both started from. Changes that don't overlap are both kept; where both changed the same thing,
// yours is kept and the place is reported. Pure logic, shared with the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseMerge = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

  function stable(v) {
    if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
    if (isObj(v)) return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}`;
    return JSON.stringify(v === undefined ? null : v);
  }
  const same = (a, b) => a === b || stable(a) === stable(b);

  // Items with an id are matched by it; others by their content (an edit then counts as remove + add)
  function keyed(list) {
    const seen = new Map(), out = new Map();
    for (const item of list || []) {
      let k;
      if (isObj(item) && item.id != null && item.id !== "") k = `id:${item.id}`;
      else {
        const s = `v:${stable(item)}`;
        const n = (seen.get(s) || 0) + 1;
        seen.set(s, n);
        k = `${s}#${n}`;
      }
      out.set(k, item);
    }
    return out;
  }

  function mergeArrays(base, mine, theirs, path, conflicts) {
    const B = keyed(base), M = keyed(mine), T = keyed(theirs);
    const result = new Map();
    for (const [k, m] of M) {
      if (T.has(k)) result.set(k, B.has(k) ? mergeValue(B.get(k), m, T.get(k), path, conflicts) : mergeValue(undefined, m, T.get(k), path, conflicts));
      else if (!B.has(k)) result.set(k, m); // you added it
      else if (!same(B.get(k), m)) { result.set(k, m); conflicts.push({ path, why: "deleted by them, changed by you" }); }
      // else they deleted it and you left it alone
    }
    // What they added, placed after the item before it in their list
    const order = [...result.keys()];
    let prev = null;
    for (const [k, t] of T) {
      if (M.has(k)) { prev = k; continue; }
      if (B.has(k)) {
        if (same(B.get(k), t)) continue; // you deleted it and they left it alone
        conflicts.push({ path, why: "deleted by you, changed by them" }); // keep their change rather than lose it
      }
      result.set(k, t);
      const at = prev === null ? 0 : order.indexOf(prev) + 1;
      order.splice(at > 0 || prev === null ? at : order.length, 0, k);
      prev = k;
    }
    return order.map(k => result.get(k));
  }

  function mergeObjects(base, mine, theirs, path, conflicts) {
    const b = isObj(base) ? base : {};
    const out = {};
    const keys = new Set([...Object.keys(mine), ...Object.keys(theirs)]);
    for (const k of keys) {
      const p = path.length ? path : [k];
      const inM = k in mine, inT = k in theirs, inB = k in b;
      if (inM && inT) out[k] = mergeValue(inB ? b[k] : undefined, mine[k], theirs[k], p, conflicts);
      else if (inM) { if (!inB || !same(b[k], mine[k])) out[k] = mine[k]; }
      else if (!inB || !same(b[k], theirs[k])) out[k] = theirs[k];
    }
    return out;
  }

  function mergeValue(base, mine, theirs, path, conflicts) {
    if (same(mine, theirs)) return mine;
    if (base !== undefined && same(base, mine)) return theirs;
    if (base !== undefined && same(base, theirs)) return mine;
    if (isObj(mine) && isObj(theirs)) return mergeObjects(base, mine, theirs, path, conflicts);
    if (Array.isArray(mine) && Array.isArray(theirs)) return mergeArrays(Array.isArray(base) ? base : [], mine, theirs, path, conflicts);
    conflicts.push({ path, why: "changed by both" });
    return mine;
  }

  /** { merged, conflicts: [{ path: [topLevelKey], why }] } — base is the copy both started from */
  function merge(base, mine, theirs) {
    const conflicts = [];
    const merged = mergeValue(base, mine, theirs, [], conflicts);
    return { merged, conflicts };
  }

  /** The top-level parts of the case where both sides changed the same thing */
  const conflictAreas = conflicts => [...new Set(conflicts.map(c => c.path[0]).filter(Boolean))];

  return { merge, conflictAreas, same };
});
