// Agent tool for getting your own health records under HIPAA's right of access, the same as Your health records in the menu (#947)
(function () {
  AgentTools.register({
    name: "health_records_access",
    description: "Get my own medical records from a doctor, hospital, pharmacy or health plan under HIPAA's right of access: the request, the 30-day answer date and one extension, a fee that's too high, a denial or no answer, and an HHS Office for Civil Rights complaint. " +
      "Records each request, flags fee problems, and drafts the request letter, a follow-up and an OCR complaint summary. (Records of the other side or a third party: use subpoenas.)",
    parameters: { type: "object", properties: {
      add: { type: "array", items: { type: "object" }, description: "[{ holder, kind: provider|plan, records, dates, format: electronic|paper|either, sentOn, sentHow: portal|email|mail|fax|inPerson, feeQuoted (dollars), perPage }]" },
      update: { type: "object", description: "{ id, ...fields: extensionOn, deniedOn, deniedWhy, receivedOn, feeQuoted, perPage, notes }" },
      remove: { type: "string" },
      draft: { type: "object", description: "{ id, which: request|followup|ocr }" } } },
    edits: true,
    guide: "health_records_access tracks requests for the user's own medical records under HIPAA (164.524) and drafts the request, follow-up and OCR complaint.",
    run: async (args, ctx) => {
      const H = HealthRecordsAccess, steps = [];
      if (args.add || args.update || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      for (const x of Array.isArray(args.add) ? args.add : []) { const r = H.add(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add?.length) steps.push(`Added ${args.add.length} request${args.add.length === 1 ? "" : "s"}`);
      if (args.update) { const { id, ...f } = args.update; const r = H.update(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${id}`); }
      if (args.remove) { const r = H.remove(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftHealthRecordsDoc(args.draft.id, args.draft.which || "request"); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const requests = H.read(caseData).requests.map(r => ({ ...r, status: H.status(r), feeIssue: H.feeIssue(r) }));
      return { result: { requests, warnings: H.warnings(caseData), drafted, note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
