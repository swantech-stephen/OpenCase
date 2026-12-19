// Agent tool for updating discovery answers (#758), the same as Discovery → Update my discovery answers
(function () {
  AgentTools.register({
    name: "supplement_discovery",
    description: "Update or supplement my discovery answers (duty to supplement): answers that promised more ('will supplement'), people and documents added since the answers were served, witnesses never disclosed. Can save the date answers were served, write the update to an answer, draft the supplemental response, or log it as served.",
    parameters: { type: "object", properties: {
      answered: { type: "object", description: "Dates our answers were served, by kind: { interrogatories, documentRequests, admissions } as YYYY-MM-DD" },
      updates: { type: "array", description: "Updates to write, in the person's words or from the case", items: { type: "object", properties: {
        kind: { type: "string", enum: ["interrogatories", "documentRequests", "admissions"] }, number: { type: "number" }, text: { type: "string" } }, required: ["kind", "number", "text"] } },
      draft: { type: "boolean", description: "Draft the supplemental response from the updates" },
      servedOn: { type: "string", description: "YYYY-MM-DD: log the updates as served" } } },
    edits: true,
    guide: "supplement_discovery finds discovery answers that need updating and drafts the supplemental response.",
    run: async (args, ctx) => {
      const S = SupplementDiscovery, changes = [];
      const answered = args.answered && typeof args.answered === "object" ? Object.entries(args.answered).filter(([, v]) => v) : [];
      const updates = Array.isArray(args.updates) ? args.updates : [];
      if (answered.length || updates.length || args.draft || args.servedOn) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      for (const [k, v] of answered) { const r = S.markAnswered(caseData, k, v); if (r.error) return ctx.fail(r.error); changes.push(`answers served ${v}`); }
      for (const u of updates) { const r = S.setDraft(caseData, u.kind, u.number, u.text); if (r.error) return ctx.fail(r.error); changes.push(`updated ${S.KINDS[u.kind]} No. ${u.number}`); }
      let drafted = null;
      if (args.draft) { const r = draftSupplementalResponse(); if (r.error) return ctx.fail(r.error); drafted = r.title; changes.push("drafted the response"); }
      if (args.servedOn) { const r = S.recordServed(caseData, args.servedOn); if (r.error) return ctx.fail(r.error); changes.push(`served ${args.servedOn}`); }
      if (changes.length) saveCaseState();
      const r = S.review(caseData, lawPartyOpts());
      return { result: { promised: r.promised, newSince: r.newSince, undisclosed: r.undisclosed, pending: r.pending.map(p => ({ kind: p.kind, number: p.number })), served: r.served, warnings: r.warnings, drafted },
        step: changes.length ? { text: `Discovery supplement: ${changes.join(", ")}` } : undefined };
    }
  });
})();
