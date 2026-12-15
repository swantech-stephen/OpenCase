// The subagent pool: one queue for every AI job that runs as a subagent (the chat agent's run_subagents tasks,
// Find response, the case board's Suggest connections), so AI settings → "Subagents running at once" holds across
// all of them together, not per feature. Jobs wait their turn in order; each can be stopped while it waits or runs.
// Dual-format, no DOM code: require()d in tests, imported as a module in the browser (sets window.AgentPool).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AgentPool = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const STATES = ["waiting", "running", "done", "failed", "stopped"];

  /**
   * A pool. `limit()` is read each time a slot frees up, so a change in AI settings applies to the next job;
   * 0, a negative number or Infinity means no limit. `now()` is for tests. A running job the user stops gets
   * `stopGraceMs` to wrap up; after that its slot is freed and its promise resolves with undefined even if its
   * work is still unwinding, so a stuck job can't hold a slot. `recent` finished jobs are kept for the panel.
   */
  function create({ limit = () => 3, now = () => Date.now(), stopGraceMs = 5000, recent = 12, setTimer = (fn, ms) => setTimeout(fn, ms) } = {}) {
    let seq = 0;
    const jobs = [];            // waiting and running, in the order they were asked for
    const history = [];         // the last few finished: { id, label, group, state, error, finishedAt, ms }
    const listeners = new Set();
    const cap = () => { const n = Number(limit()); return n > 0 ? n : Infinity; };
    const changed = () => listeners.forEach(fn => { try { fn(list()); } catch { /* a listener's error isn't the job's */ } });

    function list() {
      return jobs.map(j => ({ id: j.id, label: j.label, group: j.group, state: j.state, queuedAt: j.queuedAt, startedAt: j.startedAt || null, detail: j.detail || "" }));
    }

    // Two lanes with the same limit: ordinary jobs, and "outside" jobs started from inside a job that holds a
    // slot (a subagent's own searches). The second lane can't wait on the first, so nothing waits for itself,
    // and the limit still holds there: 40 searches from one subagent run `limit` at a time, not all at once.
    function pump() {
      const running = { false: 0, true: 0 };
      jobs.forEach(j => { if (j.state === "running") running[j.outside]++; });
      for (const job of jobs) {
        if (job.state !== "waiting" || running[job.outside] >= cap()) continue;
        running[job.outside]++;
        start(job);
      }
    }

    function finish(job, state, error) {
      if (job.finished) return false;
      job.finished = true;
      const at = jobs.indexOf(job);
      if (at >= 0) jobs.splice(at, 1);
      job.state = state;
      if (job.abort) { try { job.abort.abort(); } catch { /* ignore */ } }   // nothing it started keeps running
      history.unshift({ id: job.id, label: job.label, group: job.group, state, error: error ? String(error.message || error) : "", finishedAt: now(), ms: job.startedAt ? now() - job.startedAt : 0 });
      history.length = Math.min(history.length, recent);
      changed();
      pump();
      return true;
    }

    function start(job) {
      job.state = "running";
      job.startedAt = now();
      changed();
      job.abort = typeof AbortController === "function" ? new AbortController() : null;
      const ctx = { id: job.id, signal: job.abort ? job.abort.signal : null, stopped: () => job.stopRequested, setDetail: text => { if (job.finished) return; job.detail = String(text || ""); changed(); } };
      Promise.resolve()
        .then(() => job.fn(ctx))
        .then(value => { if (finish(job, job.stopRequested ? "stopped" : "done")) job.resolve(value); },
              err => {
                const stop = job.stopRequested || (err && (err.stopped || err.name === "AbortError"));
                if (!finish(job, stop ? "stopped" : "failed", stop ? null : err)) return;
                if (stop) job.resolve(undefined); else job.reject(err);
              });
    }

    /**
     * Queues `fn(ctx)` and resolves with what it returns. `label` names it in the panel, `group` lets a feature
     * stop all of its jobs at once, `onStop` is called when the user stops it while it runs. `outside: true` queues it
     * in a lane of its own (same limit): for work started from inside a job that already holds a slot, which would
     * otherwise wait for itself.
     */
    function run(fn, { label = "Subagent", group = "", onStop = null, outside = false } = {}) {
      return new Promise((resolve, reject) => {
        const job = { id: ++seq, fn, label: String(label), group: String(group), onStop, outside: !!outside, state: "waiting", queuedAt: now(), resolve, reject, stopRequested: false };
        jobs.push(job);
        changed();
        pump();
      });
    }

    /** Stops one job: a waiting one never starts (its promise resolves with undefined), a running one is asked to. */
    function stop(id) {
      const job = jobs.find(j => j.id === id);
      if (!job) return false;
      job.stopRequested = true;
      if (job.state === "waiting") { finish(job, "stopped"); job.resolve(undefined); return true; }
      if (typeof job.onStop === "function") { try { job.onStop(); } catch { /* ignore */ } }
      if (job.abort) { try { job.abort.abort(); } catch { /* ignore */ } }
      // A job that doesn't wind up in time is let go: its slot frees and its caller gets undefined
      setTimer(() => { if (finish(job, "stopped")) job.resolve(undefined); }, stopGraceMs);
      changed();
      return true;
    }

    /** Stops every job in a group (or all of them). Returns how many. */
    function stopGroup(group) {
      return jobs.filter(j => group == null || j.group === group).map(j => j.id).filter(stop).length;
    }

    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    /** Starts waiting jobs that now have room (after the limit was raised in AI settings) */
    function refresh() { pump(); changed(); }

    return { run, limit: cap, stop, stopGroup, list, subscribe, refresh, recent: () => history.slice(), counts: () => ({ running: jobs.filter(j => j.state === "running").length, waiting: jobs.filter(j => j.state === "waiting").length }) };
  }

  return { STATES, create };
});
