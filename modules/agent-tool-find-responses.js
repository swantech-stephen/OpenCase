// Agent tool: find_responses. The agent's way to press Find response (find-item-response.js) on requests: the same
// searches start under each request, in the shared subagent pool, and the agent gets back what each found. The
// suggestions stay under the requests for the user to Accept or Dismiss, unless the agent is told to accept them.
(function () {
  const KINDS = { admissions: "timeline", interrogatories: "interrogatories", documentRequests: "documentRequests" };
  const MAX_ITEMS = 25;
  const clip = (t, n) => { const s = String(t || ""); return s.length > n ? `${s.slice(0, n)}…` : s; };

  // The items to search: those named (event numbers for admissions, request numbers otherwise), or every one
  // still waiting for a response
  function pick(kind, wanted) {
    const list = caseData[ResponseFinder.kindInfo(kind).listKey] || [];
    const rows = list.map((item, idx) => ({ item, idx, number: kind === "admissions" ? idx + 1 : ResponseFinder.numberOf(caseData, kind, idx) }))
      .filter(r => r.item && typeof r.item === "object");
    if (Array.isArray(wanted) && wanted.length) {
      const set = new Set(wanted.map(n => parseInt(n, 10)).filter(n => n > 0));
      return rows.filter(r => set.has(r.number));
    }
    return rows.filter(r => {
      if (kind === "admissions" && !PartySide.isOurs(r.item, caseData.partyRole)) return false;
      return DiscoveryResponse.needsResponse(kind, DiscoveryResponse.statusOf(kind, r.item), r.item.response);
    });
  }

  /** The numbers of the items still waiting for a response (for playbooks, which work through them a few at a time) */
  window.findResponseNumbers = function findResponseNumbers(kind) {
    return KINDS[kind] ? pick(kind).filter(r => !r.item.filed).map(r => r.number) : [];
  };

  AgentTools.register({
    name: "find_responses",
    description: "Press Find response on requests: searches the case's documents (their answers, the Answer, filed discovery) for each request's response, " +
      "the same as the magnifier button on each request, running as subagents. Returns what each search found. The suggestions show under each " +
      "request for the user to Accept or Dismiss; set accept only when the user asked you to fill the responses in.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: Object.keys(KINDS), description: "admissions (chronology facts and requests for admission), interrogatories or documentRequests." },
        numbers: { type: "array", items: { type: "integer" }, description: "Which ones: event numbers for admissions, request numbers otherwise. Leave out for every one still without a response." },
        accept: { type: "boolean", description: "Write each found response to its request (the user can undo). Only when the user asked." }
      },
      required: ["kind"]
    },
    guide: "To fill in responses the case is missing, find_responses with the kind (and numbers, or none for all that need one); it searches like the Find response button. Tell the user to review the suggestions under each request unless they asked you to accept.",
    run: async (args, ctx) => {
      const kind = String(args.kind || "");
      if (!KINDS[kind]) return ctx.fail(`kind must be one of ${Object.keys(KINDS).join(", ")}.`);
      const rows = pick(kind, args.numbers);
      if (!rows.length) return { result: { ok: true, searched: 0, note: args.numbers ? "None of those numbers are in the case." : "Every one already has a response." } };
      if (rows.length > MAX_ITEMS) return ctx.fail(`That's ${rows.length} requests; search at most ${MAX_ITEMS} per call (give numbers).`);
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const jobs = await Promise.all(rows.map(r => findItemResponse(KINDS[kind], r.idx, { outside: ctx.inPool })));
      const results = [];
      let accepted = 0;
      rows.forEach((r, i) => {
        const job = jobs[i];
        const entry = { number: r.number, state: job ? job.state : "stopped" };
        if (job && job.state === "found") {
          Object.assign(entry, { status: job.suggestion.status || "", response: clip(job.suggestion.response, 400), page: job.suggestion.page || "" });
          const check = job.suggestion.check;
          if (check) entry.secondReading = check.failed ? check.why : check.agreed ? "confirmed by 2 models" : `disagrees: ${check.why}${check.other && check.other.found ? ` It read: "${clip(check.other.response, 200)}" (${check.other.page})` : ""}`;
          if (args.accept && !r.item.filed && ctx.claimEdit() == null) {
            ResponseFinder.apply(caseData, kind, r.idx, job.suggestion);
            responseFinderJobs.delete(r.item);
            entry.accepted = true;
            accepted++;
          }
        } else if (job && job.reason) entry.reason = clip(job.reason, 200);
        results.push(entry);
      });
      if (accepted) { saveCaseState(); renderAll(); }
      const found = results.filter(x => x.state === "found").length;
      const label = kind === "admissions" ? "fact" : (DISCOVERY_SETS[kind] ? DISCOVERY_SETS[kind].itemLabel.toLowerCase() : "request");
      const text = `Find response on ${rows.length} ${label}${rows.length === 1 ? "" : "s"}: ${found} found${accepted ? `, ${accepted} filled in` : ", shown under each for review"}`;
      logAI("Agent: Find response", text);
      return { result: { ok: true, searched: rows.length, found, accepted, results }, step: { text } };
    }
  });
})();
