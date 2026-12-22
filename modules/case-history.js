// Earlier versions of the case, for Undo and the History list (issue #94). No DOM code: shared with the tests.
//
// Each save hands the saved record (page images already replaced by references, case-image-store.js) to
// observe(). When the case changed since the last save, the version before the change becomes a history entry,
// labelled with what changed it ("deleting Exhibit 2", "the agent's changes", or "edits"). Edits that follow
// each other within a few seconds are one entry, so typing doesn't fill the list. While a hold is on (an agent
// run), nothing is recorded; when it ends, everything the run changed is one entry.
//
// Undo restores the newest entry; Undo again goes one further back. Restoring also records the version it
// replaces, so an undo can itself be undone from the History list.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseHistory = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const LIMIT = 20;
  const MERGE_MS = 5000;

  function create(entries = []) {
    return {
      entries: Array.isArray(entries) ? entries.filter(e => e && e.hash && (e.record || e.key)) : [],   // a record, or the key it is stored under
      current: null,      // { record, hash } as last saved
      pending: null,      // { label, kind } for the next change
      hold: 0,            // > 0 while an agent run is going
      holdLabel: "",
      cursor: null,       // index of the entry the last Undo restored
    };
  }

  /** The first save after loading: the case as it is now, with nothing recorded */
  function baseline(history, record, hash) {
    history.current = { record, hash };
  }

  /** Names the next change, for its entry: "deleting Exhibit 2". kind "undo" marks a restore. */
  function label(history, text, kind = "change") {
    if (!history.hold) history.pending = { label: String(text || "edits"), kind };
  }

  function startHold(history, text) {
    if (!history.hold++) history.holdLabel = String(text || "edits");
  }

  /** Ends a hold. The next save then records the version from before the hold, if the case changed. */
  function endHold(history) {
    if (history.hold && !--history.hold) history.pending = { label: history.holdLabel, kind: "change" };
  }

  /**
   * After a save: records the version the save replaced, when the case changed. Returns the new entry or null.
   * `now` is a time in ms.
   */
  function observe(history, record, hash, now = Date.now()) {
    const before = history.current;
    if (!before) { history.current = { record, hash }; return null; }
    if (before.hash === hash) return null;
    if (history.hold) return null; // the version from before the run stays as `current` until the run ends

    const pending = history.pending || { label: "edits", kind: "change" };
    history.pending = null;
    history.current = { record, hash };
    const last = history.entries[history.entries.length - 1];
    // A run of ordinary edits is one entry: keep the oldest version of the run
    if (pending.kind === "change" && pending.label === "edits" && last && last.label === "edits" && last.kind === "change"
        && history.cursor === null && now - last.lastChangeAt < MERGE_MS) {
      last.lastChangeAt = now;
      return null;
    }
    const entry = { at: now, lastChangeAt: now, label: pending.label, kind: pending.kind, hash: before.hash, record: before.record };
    history.entries.push(entry);
    if (pending.kind !== "undo") history.cursor = null;
    const over = history.entries.length - LIMIT;
    if (over > 0) {
      history.entries.splice(0, over);
      if (history.cursor !== null) history.cursor = Math.max(0, history.cursor - over);
    }
    return entry;
  }

  /** The entry Undo restores next (index), or -1: the newest one, then each older one in turn */
  function undoTarget(history) {
    let i = (history.cursor === null ? history.entries.length : history.cursor) - 1;
    while (i >= 0 && history.entries[i].kind === "undo") i--;
    return i;
  }

  /** Call before restoring entry `index`: the version being replaced is recorded as an undo entry */
  function beginRestore(history, index, text) {
    history.pending = { label: String(text || "an undo"), kind: "undo" };
    history.cursor = index;
  }

  /** Every image reference the entries use, so stored images they need are kept */
  function refs(history, refsIn) {
    const out = new Set();
    // An entry whose record is kept in storage, not in memory, carries its image references with it
    history.entries.forEach(e => (Array.isArray(e.refs) ? e.refs : e.record ? refsIn(e.record) : []).forEach(r => out.add(r)));
    if (history.current) refsIn(history.current.record).forEach(r => out.add(r));
    return out;
  }

  /** What is saved: the entries, without the working state */
  const toStored = history => history.entries.map(({ at, lastChangeAt, label, kind, hash, record }) => ({ at, lastChangeAt, label, kind, hash, record }));

  /**
   * What is saved as the list: each entry without its record, which is stored under its own key (entry.key).
   * One item holding every version grew past what a browser stores in one piece on a large case, and each save
   * rewrote all of it.
   */
  const toIndex = history => history.entries.map(({ at, lastChangeAt, label, kind, hash, key, refs: imageRefs, bytes }) => ({ at, lastChangeAt, label, kind, hash, key, refs: imageRefs || [], bytes: bytes || 0 }));

  /**
   * Keeps the stored versions within a size: drops the oldest while their sizes (entry.bytes) add up to more than
   * `budget`, always keeping the newest `min`. Returns the entries dropped.
   */
  function trim(history, budget, min = 3) {
    const dropped = [];
    let total = history.entries.reduce((sum, e) => sum + (Number(e.bytes) || 0), 0);
    while (history.entries.length > min && total > budget) {
      const gone = history.entries.shift();
      total -= Number(gone.bytes) || 0;
      dropped.push(gone);
      if (history.cursor !== null) history.cursor = Math.max(0, history.cursor - 1);
    }
    return dropped;
  }

  return { LIMIT, MERGE_MS, create, baseline, label, startHold, endHold, observe, undoTarget, beginRestore, refs, toStored, toIndex, trim };
});
