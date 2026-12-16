// Agent tools for the settlement agreement (#523), the same as the Settlement agreement window
(function () {
  AgentTools.register({
    name: "draft_settlement_agreement",
    description: "Drafts a settlement agreement and release from the agreed terms (who pays, amount, pay-by date, release, dismissal, late payment, confidentiality) and puts the payment and dismissal dates in the End the case checklist. Missing terms come from the saved ones or the latest settlement offer.",
    parameters: { type: "object", properties: {
      payer: { type: "string" }, payee: { type: "string" }, amount: { type: "string", description: "e.g. $5,000" },
      payBy: { type: "string", description: "YYYY-MM-DD" }, method: { type: "string" },
      release: { type: "string", enum: Object.keys(SettlementAgreement.RELEASES) },
      prejudice: { type: "string", enum: ["with", "without"] }, whoFiles: { type: "string", enum: ["plaintiff", "defendant", "both"] },
      dismissDays: { type: "number" }, cureDays: { type: "number" },
      lateRemedy: { type: "string", enum: Object.keys(SettlementAgreement.REMEDIES) },
      confidential: { type: "boolean" }, noAdmission: { type: "boolean" }, taxes: { type: "boolean" }, other: { type: "string" } } },
    edits: true,
    guide: "draft_settlement_agreement writes the settlement agreement and sets the close-out dates; it sends and signs nothing.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const out = draftSettlementAgreement(args);
      if (out.error) return ctx.fail(out.error);
      return { result: { ok: true, draft: out.draft.title, ...out.dates }, step: { text: "Drafted the settlement agreement" } };
    }
  });
  AgentTools.register({
    name: "check_settlement_agreement",
    description: "Checks a settlement agreement the other side sent for terms that often hurt the person signing: a release broader than the case, unknown claims waived, release before payment, no payment date, confidentiality penalties, indemnity, one-way non-disparagement, no dismissal terms.",
    parameters: { type: "object", properties: { text: { type: "string", description: "The agreement's text" } }, required: ["text"] },
    edits: false,
    guide: "check_settlement_agreement flags risky terms in the agreement they sent.",
    run: async (args, ctx) => {
      if (!String(args.text || "").trim()) return ctx.fail("Give the agreement's text.");
      return { result: { flags: checkTheirAgreement(args.text) } };
    }
  });
})();
