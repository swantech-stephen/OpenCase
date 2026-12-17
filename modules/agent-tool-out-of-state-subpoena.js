// Agent tool for subpoenas in another state (#760), the same as Subpoenas → Another state
(function () {
  AgentTools.register({
    name: "out_of_state_subpoena",
    description: "Subpoena a person, company or records in another state: the Uniform Interstate Depositions and Discovery Act (UIDDA) steps, a commission when the state doesn't use it, the 100-mile rule in federal court, and the letter asking the other state's clerk to issue a local subpoena. Without an id, lists subpoenas that cross state lines.",
    parameters: { type: "object", properties: {
      id: { type: "string", description: "Subpoena id, e.g. SP1" },
      state: { type: "string", description: "Two-letter state where the person is" }, county: { type: "string" },
      uidda: { type: "string", enum: ["yes", "no", ""] }, requestedOn: { type: "string" }, issuedOn: { type: "string" }, localCaseNo: { type: "string" }, place: { type: "string" },
      draft: { type: "boolean", description: "Draft the letter to the other state's clerk" } } },
    edits: true,
    guide: "out_of_state_subpoena explains and drafts what's needed to subpoena someone in another state.",
    run: async (args, ctx) => {
      if (!args.id) return { result: { crossing: OutOfStateSubpoena.crossing(caseData).map(r => ({ id: r.id, recipient: r.recipient, state: r.recipientState, path: r.path })) } };
      const fields = {};
      ["state", "county", "uidda", "requestedOn", "issuedOn", "localCaseNo", "place"].forEach(k => { if (args[k] !== undefined) fields[k] = args[k]; });
      if (Object.keys(fields).length || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (Object.keys(fields).length) { const r = OutOfStateSubpoena.set(caseData, args.id, fields); if (r.error) return ctx.fail(r.error); saveCaseState(); }
      let drafted = null;
      if (args.draft) { const r = draftClerkRequest(args.id); if (r.error) return ctx.fail(r.error); drafted = r.title; }
      const r = OutOfStateSubpoena.review(caseData, args.id);
      if (r.error) return ctx.fail(r.error);
      return { result: { ...r, drafted }, step: drafted ? { text: `Drafted "${drafted}"` } : Object.keys(fields).length ? { text: `Updated the out-of-state subpoena ${r.id}` } : undefined };
    }
  });
})();
