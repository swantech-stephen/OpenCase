// Run journal (issue #507): long AI jobs (Find response, Check against filings, Find contradictions, the case board's
// Suggest connections) write an entry when they start and remove it when they end, stopped or not. An entry still
// there after the page reloads (a crash, a sleeping laptop, a closed tab) is a job that was cut off; the Subagents
// panel offers to resume it, and the feature skips the parts it already finished (`progress`).
// Shared with Node (tests). Storage is anything with getItem/setItem (localStorage in the browser).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RunJournal = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const KEY = "opencase.runJournal";
  const MAX = 200;
  const MAX_AGE = 7 * 86400000;
  const MAX_DONE = 2000;

  function memoryStorage() {
    const m = new Map();
    return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
  }

  /**
   * A journal for this page load. `session` tells this load's entries from those a previous load left behind.
   * Every method reads and writes storage, so two tabs on the same case don't overwrite each other's entries.
   */
  function create({ storage = memoryStorage(), key = KEY, session = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, now = () => Date.now() } = {}) {
    const read = () => {
      try {
        const all = JSON.parse(storage.getItem(key) || "[]");
        return Array.isArray(all) ? all.filter(e => e && e.uid && e.kind && now() - (e.at || 0) < MAX_AGE) : [];
      } catch { return []; }
    };
    const write = all => { try { storage.setItem(key, JSON.stringify(all.slice(-MAX))); } catch { /* full or blocked: the job still runs */ } };
    const sameJob = (e, caseKey, kind, args) => e.session === session && e.caseKey === caseKey && e.kind === kind && JSON.stringify(e.args) === JSON.stringify(args);

    /**
     * A job started. The same job started again on this load (several batches of one run) shares the entry and
     * counts up, so the entry goes only when the last one ends. Returns the entry's uid.
     */
    function begin(caseKey, { kind, args = {}, label = "" } = {}) {
      if (!kind) return null;
      const all = read();
      const same = all.find(e => sameJob(e, caseKey || "", kind, args));
      if (same) { same.count = (same.count || 1) + 1; write(all); return same.uid; }
      const uid = `r${now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
      all.push({ uid, session, caseKey: caseKey || "", kind, args, label: String(label || kind), at: now(), count: 1, done: [] });
      write(all);
      return uid;
    }

    /** One part of the job finished (an item checked): a resumed job skips it */
    function progress(uid, doneKey) {
      if (!uid || doneKey == null) return;
      const all = read();
      const e = all.find(x => x.uid === uid);
      if (!e || e.done.includes(String(doneKey))) return;
      e.done.push(String(doneKey));
      if (e.done.length > MAX_DONE) e.done = e.done.slice(-MAX_DONE);
      write(all);
    }

    /** The job ended (done, failed or stopped by the user): forget it */
    function end(uid) {
      if (!uid) return;
      const all = read();
      const i = all.findIndex(x => x.uid === uid);
      if (i < 0) return;
      if ((all[i].count || 1) > 1 && all[i].session === session) all[i].count--;
      else all.splice(i, 1);
      write(all);
    }

    /** Jobs a previous page load left unfinished, for this case (or every case with no key), oldest first */
    function interrupted(caseKey) {
      return read().filter(e => e.session !== session && (caseKey == null || e.caseKey === caseKey)).sort((a, b) => a.at - b.at);
    }

    /** Takes one interrupted job off the journal (to resume it, or to drop it) and returns it */
    function take(uid) {
      const all = read();
      const i = all.findIndex(x => x.uid === uid && x.session !== session);
      if (i < 0) return null;
      const [e] = all.splice(i, 1);
      write(all);
      return e;
    }

    /** Drops every interrupted job for a case; returns how many */
    function discard(caseKey) {
      const all = read();
      const keep = all.filter(e => e.session === session || (caseKey != null && e.caseKey !== caseKey));
      write(keep);
      return all.length - keep.length;
    }

    /** This load's jobs that are running */
    const active = caseKey => read().filter(e => e.session === session && (caseKey == null || e.caseKey === caseKey));

    return { session, begin, progress, end, interrupted, take, discard, active };
  }

  return { KEY, create, memoryStorage };
});
