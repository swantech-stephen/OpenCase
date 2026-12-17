// Agent tool for interpleader (#698): the same fund, claimants, warnings and drafts as the window.
(function () {
  AgentTools.register({
    name: "interpleader",
    description: "Interpleader, when several people claim the same money or property (life insurance proceeds, a security deposit, an escrow). For the holder: record the fund and " +
      "claimants, check statutory interpleader, and draft the complaint in interpleader and the motion to deposit into the court registry and be discharged. For a claimant: draft the answer claiming the fund.",
    parameters: {
      type: "object",
      properties: {
        role: { type: "string", enum: Object.keys(Interpleader.ROLES) }, fund: { type: "string", description: "What the money or property is" },
        amount: { type: "string", description: "Dollars, e.g. \"$50,000\"" }, heldBy: { type: "string" },
        addClaimants: { type: "array", items: { type: "object", properties: { name: { type: "string" }, state: { type: "string", description: "Two-letter state" }, basis: { type: "string" }, amount: { type: "string" }, me: { type: "boolean" } }, required: ["name"] } },
        deposited: { type: "boolean" }, depositedOn: { type: "string", description: "YYYY-MM-DD" }, discharged: { type: "boolean" },
        draft: { type: "string", enum: ["", "complaint", "deposit", "answer"] }
      }
    },
    edits: true,
    subagents: true,
    guide: "When several people claim the same money or property, use interpleader.",
    run: async (args, ctx) => {
      const fields = Object.fromEntries(["role", "fund", "amount", "heldBy", "deposited", "depositedOn", "discharged"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || (args.addClaimants || []).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        Interpleader.set(caseData, fields);
        for (const c of args.addClaimants || []) { const out = Interpleader.addClaimant(caseData, c); if (out.error) return ctx.fail(out.error); }
        if (args.draft) drafted = draftInterpleader(args.draft);
        saveCaseState();
      }
      return { result: { ...Interpleader.state(caseData), statutory: Interpleader.statutory(caseData), warnings: Interpleader.warnings(caseData, ipOpts()), drafted,
        note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted ${drafted.title.toLowerCase()}` : "Checked the interpleader" } };
    }
  });
})();
