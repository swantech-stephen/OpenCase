// Agent tool for personal data requests (#892), the same as Personal data requests in the menu
(function () {
  AgentTools.register({
    name: "data_requests",
    description: "Personal data requests: ask a company for a copy of the data it holds about me (for evidence, or to see what it collected), or to delete, correct or stop selling it, under a state privacy law (California CCPA/CPRA, Virginia, Colorado, Connecticut, Texas, Oregon, Utah) or the GDPR. " +
      "Tracks each request's response clock (often 45 days plus a 45-day extension), the answer and the appeal; drafts the request, a follow-up when it's overdue, an appeal and a complaint to the attorney general or privacy agency.",
    parameters: { type: "object", properties: {
      add: { type: "array", description: "Requests to add", items: { type: "object", properties: { company: { type: "string" }, kind: { type: "string", enum: ["access", "delete", "correct", "optout", "portability"] }, law: { type: "string", enum: ["ccpa", "va", "co", "ct", "tx", "or", "ut", "gdpr", "other"] }, contact: { type: "string" }, sentOn: { type: "string" }, method: { type: "string" } } } },
      update: { type: "array", description: "Changes to requests by id", items: { type: "object", properties: { id: { type: "string" }, sentOn: { type: "string" }, extendedOn: { type: "string" }, answeredOn: { type: "string" }, result: { type: "string", enum: ["complete", "partial", "denied", "none"] }, appealedOn: { type: "string" }, notes: { type: "string" } } } },
      remove: { type: "string", description: "Request id to remove" },
      draft: { type: "string", enum: ["request", "followup", "appeal", "complaint"], description: "Draft for the request named by draftId" },
      draftId: { type: "string" } } },
    edits: true,
    guide: "data_requests handles privacy requests to companies (access, delete, correct, opt out) and their response clocks. Public records from a government are records_requests.",
    run: async (args, ctx) => {
      const D = DataRequests, steps = [];
      if (args.add || args.update || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      for (const x of Array.isArray(args.add) ? args.add : []) { const r = D.add(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add?.length) steps.push(`Added ${args.add.length} request${args.add.length === 1 ? "" : "s"}`);
      for (const x of Array.isArray(args.update) ? args.update : []) { const f = { ...x }; delete f.id; const r = D.edit(caseData, x && x.id, f); if (r.error) return ctx.fail(r.error); }
      if (args.update?.length) steps.push("Updated requests");
      if (args.remove) { const r = D.remove(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed a request"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftDataRequestDoc(args.draft, args.draftId); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { requests: D.list(caseData).map(r => ({ ...r, ...D.status(r) })), warnings: D.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
