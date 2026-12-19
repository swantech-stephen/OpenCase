// Agent tool for a notice of lis pendens (#673): the same property check, notice, recording and cancellation as the window.
(function () {
  AgentTools.register({
    name: "lis_pendens",
    description: "Notice of lis pendens for a case about land or a house (title, possession, a lien, undoing a transfer): checks a count involves the property, " +
      "records the legal description, county and owner, drafts the notice to record in the county land records, tracks recording, and drafts the cancellation when the case ends.",
    parameters: {
      type: "object",
      properties: {
        relief: { type: "string" }, recordedOn: { type: "string" }, book: { type: "string" }, page: { type: "string" }, endedOn: { type: "string" }, cancelledOn: { type: "string" },
        addProperties: { type: "array", items: { type: "object", properties: { description: { type: "string" }, county: { type: "string" }, parcel: { type: "string" }, owner: { type: "string" }, address: { type: "string" } } } },
        draft: { type: "string", enum: ["notice", "cancellation"] }
      }
    },
    edits: true,
    subagents: true,
    guide: "For a notice of lis pendens on land involved in the case (and cancelling it), use lis_pendens.",
    run: async (args, ctx) => {
      const fields = Object.fromEntries(["relief", "recordedOn", "book", "page", "endedOn", "cancelledOn"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || (args.addProperties || []).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        LisPendens.set(caseData, fields);
        for (const p of args.addProperties || []) { const out = LisPendens.addProperty(caseData, p); if (out.error) return ctx.fail(out.error); }
        if (args.draft) { drafted = draftLisPendens({ cancel: args.draft === "cancellation" }); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      return { result: { ...LisPendens.state(caseData), propertyCounts: LisPendens.propertyCounts(caseData), warnings: LisPendens.warnings(caseData, { law: lawId() }), drafted,
        note: "Ask the clerk how they want it recorded. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted the ${drafted.title.toLowerCase()}` : "Checked the lis pendens" } };
    }
  });
})();
