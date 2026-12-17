// Agent tool for whistleblower retaliation (#883), the same as Whistleblower retaliation in the menu
(function () {
  AgentTools.register({
    name: "whistleblower",
    description: "Whistleblower retaliation: fired, demoted, hours cut or punished at work after reporting safety problems, fraud, wage violations, pollution or discrimination, or complaining with coworkers. " +
      "Suggests the retaliation laws (OSHA 11(c), Sarbanes-Oxley, STAA, AIR21, FLSA, False Claims Act, NLRA and others), works out each short filing deadline from the retaliation date, keeps a timeline, " +
      "and drafts a complaint worksheet, a timeline exhibit and a letter asking the employer to keep records.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ employer, reported, reportedTo, reportedOn, retaliation, retaliationOn, filedOn, filedWith, notes, laws: [ids] }" },
      laws: { type: "array", items: { type: "string", enum: ["osha", "env", "air", "staa", "rail", "sox", "aca", "product", "food", "wages", "fca", "dodd", "nlra", "discrimination", "state"] }, description: "Laws to add" },
      add: { type: "array", description: "Timeline events", items: { type: "object", properties: { on: { type: "string" }, what: { type: "string" }, kind: { type: "string", enum: ["report", "retaliation", "other"] } } } },
      remove: { type: "string", description: "Timeline event id to remove" },
      draft: { type: "string", enum: ["complaint", "timeline", "preserve"], description: "Draft the complaint worksheet, the timeline or the keep-records letter" } } },
    edits: true,
    guide: "whistleblower handles retaliation for reporting wrongdoing at work and its short deadlines. A discrimination charge itself is discrimination_charge; unpaid pay is unpaid_wages.",
    run: async (args, ctx) => {
      const W = Whistleblower, steps = [];
      if (args.set || args.laws || args.add || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = W.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the retaliation record"); }
      for (const k of Array.isArray(args.laws) ? args.laws : []) { const r = W.toggleLaw(caseData, k, true); if (r.error) return ctx.fail(r.error); }
      if (Array.isArray(args.laws) && args.laws.length) steps.push(`Picked ${args.laws.length} law${args.laws.length === 1 ? "" : "s"}`);
      for (const x of Array.isArray(args.add) ? args.add : []) { const r = W.addEvent(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (Array.isArray(args.add) && args.add.length) steps.push(`Added ${args.add.length} timeline event${args.add.length === 1 ? "" : "s"}`);
      if (args.remove) { const r = W.removeEvent(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed a timeline event"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftWhistleblowerDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: W.read(caseData), suggested: W.suggest(caseData), deadlines: W.deadlines(caseData), warnings: W.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
