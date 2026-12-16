// Agent tool: initial_disclosures (issue #457). Reads what the initial disclosures list (the same build the
// Initial Disclosures template drafts from), what's been added since they were drafted, and can keep the insurance
// text. Drafting the document itself is the template's button (Documents → Initial Disclosures), which asks the user.
AgentTools.register({
  name: "initial_disclosures",
  description: "Initial disclosures: lists the people likely to have information, documents by category, the damages computation and insurance the disclosures would include, and what was added since they were last drafted (to supplement). Can record the insurance information.",
  parameters: { type: "object", properties: {
    insurance: { type: "string", description: "Insurance that may cover a judgment (company, policy number, limits), to keep with the case" }
  } },
  edits: true,
  guide: "initial_disclosures: what the initial disclosures would list and what's new since they were drafted. Point the user to Documents → Initial Disclosures to draft them.",
  run: async (args, ctx) => {
    if (typeof args.insurance === "string" && args.insurance.trim()) {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      InitialDisclosures.state(caseData).insurance = args.insurance.trim().slice(0, 2000);
      saveCaseState();
    }
    const b = InitialDisclosures.build(caseData);
    const fresh = InitialDisclosures.whatsNew(caseData);
    return {
      result: {
        people: b.people.map(p => `${p.name} (${p.role.toLowerCase()})${p.contact ? `, ${p.contact}` : ", no contact on file"}${p.subjects ? `: ${p.subjects}` : ""}`),
        documents: b.documents.map(d => `${d.category}: ${d.count}${d.bates ? ` (Bates ${d.bates})` : ""}`),
        damages: b.damages ? `${Damages.money(b.damages.principal)} in ${b.damages.lines.length} items` : "none in the damages calculator",
        insurance: b.insurance || "none recorded",
        drafted: caseData.disclosures && caseData.disclosures.servedAt ? caseData.disclosures.servedAt.slice(0, 10) : "not yet",
        added_since: fresh ? { people: fresh.people, documents: fresh.documents } : undefined
      },
      step: `Initial disclosures: ${b.people.length} people, ${b.documents.length} document categories${fresh && fresh.any ? `; ${fresh.people.length + fresh.documents.length} new since drafted` : ""}`
    };
  }
});
