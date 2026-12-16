// Agent tools for preservation letters (#500), the same as the Preservation letters window.
(function () {
  AgentTools.register({
    name: "list_preservation_letters",
    description: "Reads the preservation letters (asking someone to keep evidence: camera footage, texts, emails, vehicle data) and where each stands, plus the kinds of evidence the chronology suggests asking people to keep.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "list_preservation_letters shows each letter asking someone to keep evidence, and kinds of evidence the chronology mentions.",
    run: async () => ({
      result: {
        letters: PreservationLetters.list(caseData).map(l => ({ id: l.id, to: l.recipient, role: l.role, items: l.items, from: l.dateFrom, to_date: l.dateTo, status: PreservationLetters.status(l).text })),
        suggestions: PreservationLetters.suggestions(caseData),
        dates: PreservationLetters.dateRange(caseData)
      }
    })
  });
  AgentTools.register({
    name: "add_preservation_letter",
    description: "Drafts a preservation letter asking the other party, an insurer or a third party (store, employer, phone company) to keep evidence such as camera footage, texts, emails or vehicle data, like New preservation letter in the Preservation letters window. It's a draft for the person to send; nothing is sent.",
    parameters: { type: "object", properties: {
      recipient: { type: "string" }, role: { type: "string", enum: Object.keys(PreservationLetters.ROLES) }, address: { type: "string" },
      categories: { type: "array", items: { type: "string", enum: PreservationLetters.CATEGORIES.map(c => c.id) }, description: "Kinds of evidence to ask them to keep" },
      items: { type: "array", items: { type: "string" }, description: "Specific items to keep, added to the categories" },
      dateFrom: { type: "string", description: "YYYY-MM-DD" }, dateTo: { type: "string", description: "YYYY-MM-DD" } },
      required: ["recipient"] },
    edits: true,
    guide: "add_preservation_letter drafts a letter asking someone to keep evidence; it sends nothing.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const items = [...PreservationLetters.itemsFor(args.categories || []), ...(args.items || [])];
      const fields = { recipient: args.recipient, role: args.role, address: args.address, items };
      if (args.dateFrom) fields.dateFrom = args.dateFrom;
      if (args.dateTo) fields.dateTo = args.dateTo;
      const out = savePreservationLetter(fields);
      if (out.error) return ctx.fail(out.error);
      return { result: { ok: true, id: out.letter.id, items: out.letter.items.length }, step: { text: `Preservation letter ${out.letter.id} to ${out.letter.recipient}` } };
    }
  });
})();
