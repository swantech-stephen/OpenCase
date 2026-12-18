// Agent tool for car add-on refunds, the same as Car add-on refunds in the menu (#1002)
(function () {
  AgentTools.register({
    name: "car_addons",
    description: "Refunds of car add-ons after paying off, trading, totaling or losing the car to repossession, or add-ons never agreed to: GAP insurance, extended warranty or vehicle service contract, tire and wheel, key, paint, theft or etch, prepaid maintenance, credit life. " +
      "Records each add-on and estimates the pro rata refund, and drafts a cancellation and refund request, a follow-up or an attorney general complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ dealer, lender, car, state, boughtOn, endedOn, endReason: payoff|trade|total|repo|cancel, requestedOn, waitDays }" },
      add_addon: { type: "object", description: "{ kind: gap|service|tire|key|appearance|theft|maintenance|life|other, name, administrator, price (dollars), months (term), startOn, fee (cancel fee, dollars), agreed: yes|no|unsure }" },
      update_addon: { type: "object", description: "{ id: A1, refunded (dollars), refundedOn, ...any add_addon field }" },
      draft: { type: "string", enum: ["cancel", "followup", "ag"] } } },
    edits: true,
    guide: "car_addons estimates refunds of car add-ons (GAP, service contracts) and drafts the cancellation, a follow-up or an attorney general complaint.",
    run: async (args, ctx) => {
      const C = CarAddons, steps = [];
      if (args.set || args.add_addon || args.update_addon || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = C.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the deal"); }
      if (args.add_addon) { const r = C.addAddon(caseData, args.add_addon); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_addon) { const { id, ...f } = args.update_addon; const r = C.updateAddon(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftCarAddonsDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: C.read(caseData), analysis: C.analysis(caseData), warnings: C.warnings(caseData), drafted, note: "Money is in cents. Refunds are pro rata estimates; each contract's own formula controls. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
