// Shared logic: Night shift (issue #452). Self-hosted models are slow but free, so long AI jobs can be queued
// and left running (overnight, say): Find response on everything still waiting, Check against filings, a
// contradiction sweep, Suggest connections for every case board card, and indexing for search by meaning. Each
// job presses the same button a person would, so everything comes back as suggestions to accept or dismiss;
// nothing changes the case on its own. The queue is kept on the case (caseData.nightShift), so a reload picks it
// up where it stopped, and the report says what was found, what failed and why, the time taken and the AI use.
// No DOM code: the runner and panel are night-shift-run.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NightShift = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));

  /** What can be queued: id → { label, detail } (the browser part supplies how each one runs) */
  const JOBS = {
    "responses-admissions": { court: true, label: "Find response: requests for admission", detail: "Searches the documents for the response to each fact and request for admission still waiting for one." },
    "responses-interrogatories": { court: true, label: "Find response: interrogatories", detail: "Searches the documents for the answer to each interrogatory still waiting for one." },
    "responses-documentRequests": { court: true, label: "Find response: requests for production", detail: "Searches the documents for the response to each request for production still waiting for one." },
    "check-filings": { court: true, label: "Check against filings", detail: "Compares every request, response and complaint fact with the filed documents, word for word." },
    "contradictions": { court: true, label: "Find contradictions", detail: "Compares the other side's statements with each other and with the evidence." },
    "board-connections": { court: true, label: "Suggest connections on the case board", detail: "Runs Suggest connections on every card on the case board." },
    "page-digests": { label: "Page digests", detail: "Writes a short digest of every page, so agents find the right page in one step." },
    "meaning-index": { label: "Index for search by meaning", detail: "Prepares every page for search by meaning (needs an embedding model in AI settings)." }
  };
  const ORDER = Object.keys(JOBS);
  /** The jobs a matter is offered: a records matter has no discovery, filings or case board to work (#1380) */
  const orderFor = court => (court ? ORDER : ORDER.filter(id => !JOBS[id].court));
  const STATES = ["queued", "running", "done", "failed", "stopped", "skipped"];

  function state(caseData) {
    const s = caseData.nightShift && typeof caseData.nightShift === "object" ? caseData.nightShift : (caseData.nightShift = {});
    if (!Array.isArray(s.jobs)) s.jobs = [];
    s.active = Boolean(s.active);
    if (typeof s.stopAt !== "string") s.stopAt = "";
    return s;
  }

  const newId = () => `ns-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  /**
   * Starts a night shift with these jobs (ids from JOBS, run in JOBS order) and an optional stop time ("HH:MM",
   * the next time the clock reads it). Replaces a finished shift; refuses while one is running.
   */
  function start(caseData, ids, { stopAt = "", now = Date.now() } = {}) {
    const s = state(caseData);
    if (s.active && s.jobs.some(j => j.status === "queued" || j.status === "running")) return { error: "A night shift is already running. Stop it first." };
    const wanted = ORDER.filter(id => (ids || []).includes(id));
    if (!wanted.length) return { error: "Pick at least one job." };
    const stop = /^\d{1,2}:\d{2}$/.test(str(stopAt)) ? stopAt : "";
    caseData.nightShift = { active: true, startedAt: now, stopAt: stop, stopAtMs: stop ? nextClock(stop, now) : 0, finishedAt: 0, jobs: wanted.map(kind => ({ id: newId(), kind, status: "queued" })) };
    return { ok: true, shift: caseData.nightShift };
  }

  /** The next time the clock reads HH:MM, from `now` (later today, or tomorrow) */
  function nextClock(hhmm, now = Date.now()) {
    const [h, m] = str(hhmm).split(":").map(Number);
    const d = new Date(now);
    d.setHours(h, m, 0, 0);
    if (d.getTime() <= now) d.setDate(d.getDate() + 1);
    return d.getTime();
  }

  /** The job to run next, or null. A job left "running" (the page closed mid-job) is run again. */
  function next(caseData, now = Date.now()) {
    const s = state(caseData);
    if (!s.active) return null;
    if (s.stopAtMs && now >= s.stopAtMs) return null;
    return s.jobs.find(j => j.status === "running") || s.jobs.find(j => j.status === "queued") || null;
  }

  function begin(caseData, id, { now = Date.now(), usage = null } = {}) {
    const j = state(caseData).jobs.find(x => x.id === id);
    if (!j) return null;
    j.status = "running";
    j.startedAt = now;
    j.tries = (j.tries || 0) + 1;
    if (usage) j.usageBefore = usage;
    return j;
  }

  const diffUsage = (a, b) => (a && b ? { calls: Math.max(0, (b.calls || 0) - (a.calls || 0)), inTok: Math.max(0, (b.inTok || 0) - (a.inTok || 0)), outTok: Math.max(0, (b.outTok || 0) - (a.outTok || 0)) } : null);

  /** Records how a job ended: { status: done|failed|stopped|skipped, summary, found, error } */
  function finish(caseData, id, { status = "done", summary = "", found = 0, error = "", now = Date.now(), usage = null } = {}) {
    const s = state(caseData);
    const j = s.jobs.find(x => x.id === id);
    if (!j) return null;
    j.status = STATES.includes(status) ? status : "done";
    j.finishedAt = now;
    j.summary = str(summary).slice(0, 600);
    j.found = Math.max(0, Number(found) || 0);
    if (error) j.error = str(error).slice(0, 400); else delete j.error;
    const used = diffUsage(j.usageBefore, usage);
    if (used) j.usage = used;
    delete j.usageBefore;
    if (!s.jobs.some(x => x.status === "queued" || x.status === "running")) { s.active = false; s.finishedAt = now; }
    return j;
  }

  /** Stops the shift: the job running now ends as stopped, and the ones not started are left as skipped */
  function stop(caseData, { now = Date.now(), reason = "Stopped." } = {}) {
    const s = state(caseData);
    s.jobs.forEach(j => {
      if (j.status === "running") { j.status = "stopped"; j.finishedAt = now; j.summary = j.summary || reason; delete j.usageBefore; }
      else if (j.status === "queued") { j.status = "skipped"; j.summary = reason; }
    });
    s.active = false;
    s.finishedAt = now;
    return s;
  }

  const minutes = ms => {
    const m = Math.round(Math.max(0, ms) / 60000);
    return m < 1 ? "under a minute" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
  };

  /** The morning report: { lines: [{ label, status, text, time, usage }], totals, done } */
  function report(caseData) {
    const s = state(caseData);
    const lines = s.jobs.map(j => ({
      kind: j.kind,
      label: (JOBS[j.kind] || {}).label || j.kind,
      status: j.status,
      text: j.error ? `${j.summary ? `${j.summary} ` : ""}Failed: ${j.error}` : j.summary || (j.status === "queued" ? "Waiting." : j.status === "running" ? "Running…" : ""),
      time: j.startedAt && j.finishedAt ? minutes(j.finishedAt - j.startedAt) : "",
      found: j.found || 0,
      usage: j.usage || null
    }));
    const totals = s.jobs.reduce((t, j) => {
      t.found += j.found || 0;
      if (j.usage) { t.calls += j.usage.calls; t.inTok += j.usage.inTok; t.outTok += j.usage.outTok; }
      if (j.status === "failed") t.failed += 1;
      return t;
    }, { found: 0, failed: 0, calls: 0, inTok: 0, outTok: 0 });
    totals.time = s.startedAt ? minutes((s.finishedAt || Date.now()) - s.startedAt) : "";
    return { lines, totals, active: s.active, done: !s.active && s.jobs.length > 0, stopAt: s.stopAt };
  }

  /** The report as plain text, for copying */
  function reportText(caseData) {
    const r = report(caseData);
    const out = [`Night shift${r.active ? " (running)" : ""}${r.totals.time ? `: ${r.totals.time}` : ""}`];
    r.lines.forEach(l => out.push(`- ${l.label} [${l.status}]${l.time ? ` (${l.time})` : ""}: ${l.text}${l.usage ? ` · ${l.usage.calls} AI requests, ${l.usage.inTok + l.usage.outTok} tokens` : ""}`));
    out.push(`Found ${r.totals.found} thing${r.totals.found === 1 ? "" : "s"} to review${r.totals.failed ? `; ${r.totals.failed} job${r.totals.failed === 1 ? "" : "s"} failed` : ""}${r.totals.calls ? `; ${r.totals.calls} AI requests, ${r.totals.inTok + r.totals.outTok} tokens` : ""}.`);
    return out.join("\n");
  }

  return { JOBS, ORDER, orderFor, state, start, nextClock, next, begin, finish, stop, report, reportText };
});
