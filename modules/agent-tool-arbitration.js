// Agent tool for an arbitration clause (#680): the same clause reading, waiver check, warnings and drafts as the window.
(function () {
  AgentTools.register({
    name: "arbitration_clause",
    description: "Arbitration clause in a contract: move to compel arbitration and stay the lawsuit, or oppose it. Reads the clause (delegation, small-claims carve-out, class waiver, opt-out), " +
      "checks waiver by litigating first, and drafts the motion to compel or the opposition.",
    parameters: {
      type: "object",
      properties: {
        side: { type: "string", enum: ["compel", "oppose"] }, clause: { type: "string" }, source: { type: "string" },
        agreed: { type: "string", enum: ["signed", "online", "handbook", "none", "unsure"] }, appearedOn: { type: "string" }, demandedOn: { type: "string" },
        steps: { type: "array", items: { type: "string", enum: ["answer", "merits", "discovery", "counterclaim", "schedule", "hearing"] } },
        grounds: { type: "array", items: { type: "string", enum: ["noAgreement", "scope", "carveOut", "waiver", "unconscionable", "exempt"] } },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "For an arbitration clause (compelling arbitration or opposing it), use arbitration_clause.",
    run: async (args, ctx) => {
      const fields = Object.fromEntries(["side", "clause", "source", "agreed", "appearedOn", "demandedOn", "steps", "grounds"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        Arbitration.set(caseData, fields);
        if (args.draft) { drafted = draftArbitration(); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      const a = Arbitration.state(caseData);
      return { result: { side: a.side, source: a.source, agreed: a.agreed, steps: a.steps, grounds: a.grounds, clauseShows: Arbitration.readClause(a.clause),
        waiver: Arbitration.waiverSigns(caseData), warnings: Arbitration.warnings(caseData, { law: lawId() }), drafted,
        note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted the ${drafted.title.toLowerCase()}` : "Read the arbitration clause" } };
    }
  });
})();
