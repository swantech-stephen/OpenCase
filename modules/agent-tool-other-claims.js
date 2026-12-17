// Agent tool for claims against others (#692, #693): the same claims, warnings, drafts and deadline as the window.
(function () {
  AgentTools.register({
    name: "third_party_or_cross_claim",
    description: "Bring in another party: a third-party complaint (impleader) against someone not in the case who may owe us for all or part of what we're sued for (indemnity, contribution, warranty), " +
      "or a cross-claim against a co-party. Adds or updates the claim, warns when it doesn't fit or needs leave (14 days after the answer federally), and drafts the pleading or the motion for leave.",
    parameters: {
      type: "object",
      properties: {
        answerServedOn: { type: "string", description: "YYYY-MM-DD" },
        add: { type: "object", properties: { kind: { type: "string", enum: Object.keys(OtherClaims.KINDS) }, against: { type: "string" }, basis: { type: "string", enum: Object.keys(OtherClaims.BASES) }, facts: { type: "string" }, relief: { type: "string" } } },
        id: { type: "string", description: "A claim to update or draft" }, facts: { type: "string" }, relief: { type: "string" }, filedOn: { type: "string" },
        basis: { type: "string", enum: Object.keys(OtherClaims.BASES) }, draft: { type: "string", enum: ["pleading", "leave-motion"] }
      }
    },
    edits: true,
    subagents: true,
    guide: "To bring in a new party who may owe us (third-party complaint) or claim against a co-party (cross-claim), use third_party_or_cross_claim.",
    run: async (args, ctx) => {
      const edits = args.answerServedOn != null || args.add || (args.id && ["facts", "relief", "filedOn", "basis"].some(k => args[k] != null)) || args.draft;
      let id = args.id, drafted = null;
      if (edits) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (args.answerServedOn != null) OtherClaims.setAnswerServed(caseData, args.answerServedOn);
        if (args.add) { const out = OtherClaims.add(caseData, args.add); if (out.error) return ctx.fail(out.error); id = out.item.id; }
        if (args.id) { const out = OtherClaims.update(caseData, args.id, Object.fromEntries(["facts", "relief", "filedOn", "basis"].filter(k => args[k] != null).map(k => [k, args[k]]))); if (out.error) return ctx.fail(out.error); }
        if (args.draft) { if (!id) return ctx.fail("Name the claim to draft (id) or add one."); drafted = draftOtherClaim(id, { leave: args.draft === "leave-motion" }); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      const o = ocOpts(), v = OtherClaims.state(caseData);
      return { result: { answerServedOn: v.answerServedOn || "", noLeaveBy: OtherClaims.noLeaveBy(caseData, o),
        claims: v.items.map(x => ({ ...x, needsLeave: OtherClaims.needsLeave(caseData, x, o), warnings: OtherClaims.warnings(caseData, x, o) })), drafted,
        note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted: ${drafted.title}` : "Checked claims against others" } };
    }
  });
})();
