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
   * 0, a negative number or Infinity means no limit. `now()` is for tests.
   */
  function create({ limit = () => 3, now = () => Date.now() } = {}) {
    let seq = 0;
    const jobs = [];            // waiting and running, in the order they were asked for
    const listeners = new Set();
    const cap = () => { const n = Number(limit()); return n > 0 ? n : Infinity; };
    const changed = () => listeners.forEach(fn => { try { fn(list()); } catch { /* a listener's error isn't the job's */ } });

    function list() {
      return jobs.map(j => ({ id: j.id, label: j.label, group: j.group, state: j.state, queuedAt: j.queuedAt, startedAt: j.startedAt || null, detail: j.detail || "" }));
    }

    function pump() {
      let running = jobs.filter(j => j.state === "running" && !j.outside).length;
      for (const job of jobs) {
        if (running >= cap()) break;
        if (job.state !== "waiting") continue;
        running++;
        start(job);
      }
    }

    function finish(job, state) {
      const at = jobs.indexOf(job);
      if (at >= 0) jobs.splice(at, 1);
      job.state = state;
      changed();
      pump();
    }

    function start(job) {
      job.state = "running";
      job.startedAt = now();
      changed();
      Promise.resolve()
        .then(() => job.fn({ id: job.id, stopped: () => job.stopRequested, setDetail: text => { job.detail = String(text || ""); changed(); } }))
        .then(value => { finish(job, job.stopRequested ? "stopped" : "done"); job.resolve(value); },
              err => { finish(job, job.stopRequested ? "stopped" : "failed"); job.reject(err); });
    }

    /**
     * Queues `fn(ctx)` and resolves with what it returns. `label` names it in the panel, `group` lets a feature
     * stop all of its jobs at once, `onStop` is called when the user stops it while it runs. `outside: true` runs it
     * at once without taking a slot: for work started from inside a job that already holds one, which would
     * otherwise wait for itself.
     */
    function run(fn, { label = "Subagent", group = "", onStop = null, outside = false } = {}) {
      return new Promise((resolve, reject) => {
        const job = { id: ++seq, fn, label: String(label), group: String(group), onStop, outside: !!outside, state: "waiting", queuedAt: now(), resolve, reject, stopRequested: false };
        jobs.push(job);
        if (job.outside) start(job); else { changed(); pump(); }
      });
    }

    /** Stops one job: a waiting one never starts (its promise resolves with undefined), a running one is asked to. */
    function stop(id) {
      const job = jobs.find(j => j.id === id);
      if (!job) return false;
      job.stopRequested = true;
      if (job.state === "waiting") { finish(job, "stopped"); job.resolve(undefined); return true; }
      if (typeof job.onStop === "function") { try { job.onStop(); } catch { /* ignore */ } }
      changed();
      return true;
    }

    /** Stops every job in a group (or all of them). Returns how many. */
    function stopGroup(group) {
      return jobs.filter(j => group == null || j.group === group).map(j => j.id).filter(stop).length;
    }

    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

    return { run, limit: cap, stop, stopGroup, list, subscribe, counts: () => ({ running: jobs.filter(j => j.state === "running").length, waiting: jobs.filter(j => j.state === "waiting").length }) };
  }

  return { STATES, create };
});
