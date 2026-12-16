// Agent tools for the bankruptcy stay (#531), the same as the Bankruptcy stay window
(function () {
  AgentTools.register({
    name: "bankruptcy_stay",
    description: "Bankruptcy and the automatic stay: lists recorded bankruptcy filings, whether a stay is in effect, which deadlines are paused or were moved after the stay ended, what a stay usually means, and the proof of claim checklist.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "bankruptcy_stay reports bankruptcy filings, paused deadlines and the proof of claim checklist.",
    run: async () => {
      const d = new Date(), p = n => String(n).padStart(2, "0");
      const today = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
      const list = DeadlineRules.list(caseData);
      return { result: { filings: Bankruptcy.filings(caseData), activeStay: Bankruptcy.activeStay(caseData, today), about: Bankruptcy.ABOUT, check: Bankruptcy.CHECK,
        paused: list.filter(x => x.paused).map(x => x.title), moved: list.filter(x => x.originalDue).map(x => ({ title: x.title, from: x.originalDue, to: x.due })),
        proofOfClaim: Bankruptcy.filings(caseData).length ? bankruptcyProofOfClaim() : null } };
    }
  });
  AgentTools.register({
    name: "record_bankruptcy",
    description: "Records a party's bankruptcy filing (pauses the case's deadlines), records that the stay ended (end: id with endedOn), or drafts the notice of bankruptcy filing for this court (draft: id).",
    parameters: { type: "object", properties: {
      debtor: { type: "string" }, filedOn: { type: "string", description: "YYYY-MM-DD" }, chapter: { type: "number", enum: [7, 11, 13] },
      court: { type: "string" }, number: { type: "string" }, barDate: { type: "string" },
      end: { type: "string", description: "Filing id whose stay ended" }, endedOn: { type: "string" }, endReason: { type: "string", enum: Object.keys(Bankruptcy.END_REASONS) },
      draft: { type: "string", description: "Filing id to draft the notice for" } } },
    edits: true,
    guide: "record_bankruptcy records a bankruptcy filing or the end of the stay, and drafts the notice; it files nothing.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.draft) { const out = draftBankruptcyNotice(args.draft); return out.error ? ctx.fail(out.error) : { result: { ok: true, draft: out.draft.title }, step: { text: "Drafted the notice of bankruptcy filing" } }; }
      if (args.end) { const out = endBankruptcyStay(args.end, args); return out.error ? ctx.fail(out.error) : { result: { ok: true }, step: { text: `Stay ended ${out.filing.endedOn}` } }; }
      const out = recordBankruptcy(args);
      return out.error ? ctx.fail(out.error) : { result: { ok: true, id: out.filing.id }, step: { text: `Bankruptcy ${out.filing.id} recorded; deadlines paused` } };
    }
  });
})();
