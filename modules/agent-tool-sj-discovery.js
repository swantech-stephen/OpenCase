// Agent tool for asking for more discovery before answering summary judgment (#726): same facts, links, warnings and drafts as the window.
(function () {
  AgentTools.register({
    name: "need_more_discovery",
    description: "They moved for summary judgment before discovery is done: ask the court to wait or deny it for now (Rule 56(d)). List each fact still needed, why it matters, " +
      "the discovery requests still waiting for an answer that would find it, and why it isn't done; draft the request and the declaration or affidavit.",
    parameters: {
      type: "object",
      properties: {
        motionServedOn: { type: "string", description: "YYYY-MM-DD" }, responseDue: { type: "string" }, cutoff: { type: "string" }, filedOn: { type: "string" },
        outcome: { type: "string", enum: Object.keys(SjDiscovery.OUTCOMES) },
        addFacts: { type: "array", items: { type: "object", properties: { fact: { type: "string" }, matters: { type: "string" }, refs: { type: "array", items: { type: "string" }, description: "Request refs from ourRequests, e.g. interrogatories:abc" }, plan: { type: "string" }, why: { type: "string" } }, required: ["fact"] } },
        draft: { type: "boolean" },
        from: { ...ToolRouter.PAGE_ARGS.from, description: "ourRequests is a long list: start at this one" }, limit: ToolRouter.PAGE_ARGS.limit,
        query: { type: "string", description: "Only our requests with these words" }, waitingOnly: { type: "boolean", description: "Only our requests still waiting for an answer" }
      }
    },
    edits: true,
    subagents: true,
    guide: "If summary judgment comes before discovery is done, use need_more_discovery to list the facts still needed and draft the Rule 56(d) request.",
    run: async (args, ctx) => {
      const S = SjDiscovery, dates = Object.fromEntries(["motionServedOn", "responseDue", "cutoff", "filedOn", "outcome"].filter(k => args[k] != null).map(k => [k, args[k]]));
      const adds = Array.isArray(args.addFacts) ? args.addFacts : [];
      let drafted = null;
      if (Object.keys(dates).length || adds.length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        S.set(caseData, dates);
        for (const f of adds) { const r = S.addFact(caseData, f); if (r.error) return ctx.fail(r.error); }
        if (args.draft) drafted = draftSjDiscovery();
        saveCaseState();
      }
      const o = lawPartyNameOpts();
      return { result: { ...S.state(caseData), responseDueComputed: S.responseDue(caseData, o), ...(() => {
        const all = S.ourRequests(caseData);
        const p = ToolRouter.page(args.waitingOnly ? all.filter(r => r.waiting) : all, args, { limit: 25, tool: "need_more_discovery", noun: "requests", text: r => `${r.label} ${r.text}` });
        return { ourRequests: p.rows, ourRequestsPage: { ...p.info, total: all.length, waiting: all.filter(r => r.waiting).length } };
      })(), warnings: S.warnings(caseData, o), drafted,
        note: "Drafts only; this is information, not legal advice." },
        step: { text: drafted ? "Drafted a Rule 56(d) request and declaration" : adds.length ? `Listed ${adds.length} fact${adds.length === 1 ? "" : "s"} still needed` : "Checked the request for more discovery" } };
    }
  });
})();
