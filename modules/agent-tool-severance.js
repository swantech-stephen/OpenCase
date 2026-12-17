// Agent tool for severance agreement review, the same as Severance agreement in the menu (#946)
(function () {
  AgentTools.register({
    name: "severance",
    description: "Severance agreement or severance package offered when laid off or let go: the payment, benefits, release of claims, non-disparagement, non-compete, confidentiality, no-rehire. " +
      "For workers 40 and over, the Older Workers Benefit Protection Act (OWBPA) 21 or 45 days to consider and 7 days to revoke. Lists what the release could give up from the case's other panels (unpaid wages, discrimination, FMLA, workers' comp, whistleblower) and what can't be waived, and drafts questions to the employer and a counter-proposal.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ employer, givenOn, lastDay, signedOn, revokedOn, over40: yes|no, group: yes|no, amount (dollars), benefits, notes, terms: { release|nonDisparagement|confidentiality|nonCompete|nonSolicit|noRehire|cooperation|returnProperty|clawback|reference|unemployment: true/false }, owbpa: { plain|refersAdea|advisesLawyer|extraPay|groupList: true/false } }" },
      add_counters: { type: "array", items: { type: "object" }, description: "Counter-proposal asks: [{ ask, why }]" },
      remove_counter: { type: "string", description: "Counter id (C1, C2...)" },
      draft: { type: "string", enum: ["questions", "counter"] } } },
    edits: true,
    guide: "severance reviews a severance agreement: OWBPA dates, terms, what the release gives up, and drafts questions and a counter-proposal.",
    run: async (args, ctx) => {
      const S = Severance, steps = [];
      if (args.set || args.add_counters || args.remove_counter || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const f = { ...args.set }; if (typeof f.amount === "number") f.amount = String(f.amount); const r = S.set(caseData, f); if (r.error) return ctx.fail(r.error); steps.push("Updated the agreement"); }
      for (const x of Array.isArray(args.add_counters) ? args.add_counters : []) { const r = S.addCounter(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_counters?.length) steps.push(`Added ${args.add_counters.length} counter-proposal item${args.add_counters.length === 1 ? "" : "s"}`);
      if (args.remove_counter) { const r = S.removeCounter(caseData, args.remove_counter); if (r.error) return ctx.fail(r.error); steps.push("Removed a counter-proposal item"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftSeveranceDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: S.read(caseData), dates: S.dates(caseData), release: S.releaseChecklist(caseData), questions: S.questions(caseData), ideas: S.suggestions(caseData), warnings: S.warnings(caseData), drafted, note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
