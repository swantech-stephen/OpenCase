// Agent tool for parking or traffic tickets, the same as Parking or traffic ticket in the menu (#1031)
(function () {
  AgentTools.register({
    name: "ticket_contest",
    description: "Contest a parking ticket, red light or speed camera ticket, or minor traffic citation: the contest deadline, late fees, a car sold or stolen before the ticket, reasons like missing signs or a broken meter, hearings and appeals. " +
      "Records each ticket and drafts a written contest, a hearing request or an appeal.",
    parameters: { type: "object", properties: {
      add_ticket: { type: "object", description: "{ number, kind: parking|camera|traffic, agency, issuedOn, place, violation, amount (dollars), dueOn, contestBy, defenses: [signs|meter|sold|plate|permit|emergency|camera|other], soldOn }" },
      update_ticket: { type: "object", description: "{ id: T1, ...any add_ticket field, stage: unpaid|contested|hearing|appeal|paid|closed, contestedOn, hearingOn, decidedOn, result: dismissed|reduced|upheld }" },
      remove_ticket: { type: "string", description: "A ticket id like T1" },
      draft: { type: "string", enum: ["contest", "hearing", "appeal"] },
      ticket: { type: "string", description: "Draft for this ticket id only" } } },
    edits: true,
    guide: "ticket_contest tracks parking, camera and traffic tickets and drafts a written contest, a hearing request or an appeal.",
    run: async (args, ctx) => {
      const T = TicketContest, steps = [];
      if (args.add_ticket || args.update_ticket || args.remove_ticket || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.add_ticket) { const r = T.addTicket(caseData, args.add_ticket); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_ticket) { const { id, ...f } = args.update_ticket; const r = T.updateTicket(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (args.remove_ticket) { const r = T.removeTicket(caseData, args.remove_ticket); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove_ticket}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftTicketDoc(args.draft, args.ticket || ""); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: T.read(caseData), analysis: T.analysis(caseData), warnings: T.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
