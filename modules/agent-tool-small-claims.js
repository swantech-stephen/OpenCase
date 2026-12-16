// Agent tools for small claims (#519), the same as the Small claims window
(function () {
  AgentTools.register({
    name: "small_claims_status",
    description: "Small claims court: whether the case is in small claims mode, the court's dollar limit and whether the claim is within it, what small claims usually allows, the statement of claim text and the hearing kit (two-minute story, exhibits in order, witnesses, what to do if the other side doesn't show).",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "small_claims_status checks the small claims limit and gives the statement of claim and hearing kit.",
    run: async () => ({ result: { ...smallClaimsStatus(), statement: SmallClaims.statementOfClaim(caseData).text, hearingKit: smallClaimsHearingKit() } })
  });
  AgentTools.register({
    name: "set_small_claims",
    description: "Turns small claims mode on or off and sets the state and the limit the person checked, or drafts the statement of claim from the chronology and damages (draft: true).",
    parameters: { type: "object", properties: {
      on: { type: "boolean" }, state: { type: "string", description: "Two-letter state, e.g. GA" },
      limit: { type: "number", description: "The court's limit in dollars, as the person checked it" }, business: { type: "boolean" },
      draft: { type: "boolean", description: "Draft the statement of claim" } } },
    edits: true,
    guide: "set_small_claims turns small claims mode on and drafts the statement of claim; it files nothing.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const fields = {};
      ["on", "state", "limit", "business"].forEach(k => { if (args[k] !== undefined) fields[k] = args[k]; });
      if (Object.keys(fields).length) setSmallClaims(fields);
      if (args.draft) {
        const out = draftSmallClaimStatement();
        if (out.error) return ctx.fail(out.error);
        return { result: { ok: true, draft: out.draft.title, amount: out.amount, check: out.check.message }, step: { text: "Drafted the statement of claim" } };
      }
      return { result: { ok: true, ...smallClaimsStatus() }, step: { text: "Small claims settings saved" } };
    }
  });
})();
