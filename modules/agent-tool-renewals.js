// Agent tool: renewals (#1071). The same dates the Dates and renewals dialog keeps: licenses, permits, leases,
// contracts, insurance, registrations and warranties.
AgentTools.register({
  name: "renewals",
  description: "Dates and renewals: list, add, mark renewed or remove licenses, permits, certifications, leases, contracts, insurance policies, registrations, warranties and tax dates, with how often they come back and any notice window before a lease or contract renews. They show in Deadlines.",
  parameters: {
    type: "object",
    properties: {
      add: { type: "object", description: "A date to add", properties: {
        title: { type: "string", description: "What it is, e.g. \"Food handler permit\" or \"Barn lease\"" },
        kind: { type: "string", enum: Renewals.KINDS.map(k => k.id) },
        due: { type: "string", description: "The date it's due, ends or renews, YYYY-MM-DD" },
        every: { type: "number", description: "Months until it comes back (12 = yearly, 0 = once). Leave out for the usual for its kind." },
        notice: { type: "number", description: "Days before the date that notice must be given (leases, contracts)" },
        who: { type: "string", description: "The agency, landlord or company" },
        number: { type: "string", description: "License, policy or account number" },
        notes: { type: "string" }
      }, required: ["title", "due"] },
      renewed: { type: "string", description: "The id of one that was renewed or handled: a repeating one moves to its next date" },
      remove: { type: "string", description: "The id of one to remove" }
    }
  },
  edits: true,
  subagents: true,
  guide: "renewals lists dates to keep current (licenses, permits, leases, contracts, insurance, warranties); add: {title, kind, due, every, notice}, renewed: id, remove: id.",
  run: async (args = {}, ctx) => {
    const changing = args.add || args.renewed || args.remove;
    if (changing) {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
    }
    const done = step => { saveCaseState(); window.renderDeadlines?.(); return step; };
    if (args.add) {
      const res = Renewals.add(caseData, args.add);
      if (res.error) return ctx.fail(res.error);
      return { result: { added: res.item }, step: done(`Added ${res.item.title}, due ${res.item.due}`) };
    }
    if (args.renewed) {
      const res = Renewals.markRenewed(caseData, args.renewed);
      if (res.error) return ctx.fail(res.error);
      return { result: { item: res.item }, step: done(res.item.done ? `Marked ${res.item.title} done` : `${res.item.title} renewed; next due ${res.item.due}`) };
    }
    if (args.remove) {
      if (!Renewals.remove(caseData, args.remove)) return ctx.fail("No date with that id.");
      return { result: { removed: args.remove }, step: done("Removed a date") };
    }
    return { result: { items: Renewals.list(caseData), kinds: Renewals.KINDS.map(k => k.id) }, step: "Read the dates and renewals" };
  }
});
