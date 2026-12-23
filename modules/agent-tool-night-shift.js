// Agent tools: night_shift and night_shift_report. What Case → Night shift does (night-shift-run.js): queue long AI
// jobs to run one after another, overnight for example, and read the morning report. Every job only makes
// suggestions for the user to accept or dismiss, so neither tool changes the case's facts.
(function () {
  AgentTools.register({
    name: "night_shift",
    description: "Starts the night shift: queues long AI jobs to run one after another while the user is away (overnight): find responses for " +
      "admissions, interrogatories or document requests; check against the filings; find contradictions; suggest case board connections; " +
      "index for search by meaning. Results wait as suggestions. Optionally stops at a time of day. Can also stop a running shift.",
    parameters: {
      type: "object",
      properties: {
        jobs: { type: "array", items: { type: "string", enum: NightShift.ORDER }, description: "Which jobs, in the order they should run. All the ones that can run when left out." },
        stop_at: { type: "string", description: "Stop starting new work at this time of day, HH:MM in 24 hours (for example 07:00). Optional." },
        stop: { type: "boolean", description: "Stop the night shift that is running instead of starting one." }
      }
    },
    edits: false,
    subagents: false,
    guide: "night_shift queues long AI jobs (find responses, check filings, contradictions, board connections, meaning index) to run unattended; read the results later with night_shift_report.",
    run: async args => {
      if (args.stop) {
        if (!NightShift.state(caseData).active) return { result: { stopped: false, note: "No night shift is running." }, step: "No night shift running" };
        stopNightShift("Stopped by the agent.");
        return { result: { stopped: true, report: NightShift.reportText(caseData) }, step: "Stopped the night shift" };
      }
      let jobs = Array.isArray(args.jobs) && args.jobs.length ? args.jobs : NightShift.orderFor(window.screenDialect !== "records").filter(id => id !== "meaning-index" || (typeof meaningAvailable === "function" && meaningAvailable()));
      const out = startNightShift(jobs, { stopAt: typeof args.stop_at === "string" ? args.stop_at : "" });
      if (out.error) return { result: { error: out.error }, step: "Couldn't start the night shift" };
      const s = NightShift.state(caseData);
      return {
        result: { started: true, jobs: s.jobs.map(j => NightShift.JOBS[j.kind].label), stopAt: s.stopAt || null, note: "It runs in the background; Case → Night shift shows progress and the report. Keep the page open." },
        step: `Started the night shift (${s.jobs.length} job${s.jobs.length === 1 ? "" : "s"})`
      };
    }
  });

  AgentTools.register({
    name: "night_shift_report",
    description: "Reads the night shift's report: each job, what it found to review, failures, time and AI usage.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "night_shift_report says what the night shift found; point the user to where each result is reviewed.",
    run: async () => {
      const r = NightShift.report(caseData);
      if (!r.lines.length) return { result: { note: "No night shift has run on this case." }, step: "No night shift yet" };
      return { result: { running: r.active, report: NightShift.reportText(caseData), totals: r.totals }, step: "Read the night shift report" };
    }
  });
})();
