// Agent tool for robocalls and junk texts (#880), the same as Robocalls and junk texts in the menu
(function () {
  AgentTools.register({
    name: "robocalls",
    description: "Robocalls, spam calls and junk texts (TCPA, Telephone Consumer Protection Act, Do Not Call list): log each call or text, flag the ones that may count " +
      "(prerecorded calls to a cell phone without consent, telemarketing to a number on the Do Not Call Registry, calls after I said stop), total the $500 to $1,500 per call the law allows, " +
      "and draft a stop letter, a demand letter and a small claims statement.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ caller, myNumber, cell (true/false), consent: none|gave|unsure, dncOn, stopOn, notes }" },
      add: { type: "array", description: "Calls or texts to add", items: { type: "object", properties: {
        on: { type: "string", description: "YYYY-MM-DD" }, time: { type: "string", description: "HH:MM" }, from: { type: "string" },
        kind: { type: "string", enum: ["call", "text"] }, voice: { type: "string", enum: ["prerecorded", "live", "unknown"] },
        purpose: { type: "string", enum: ["sales", "debt", "info", "political", "unknown"] }, said: { type: "string" } } } },
      log: { type: "string", description: "A pasted call log, one call per line with a date and a phone number" },
      remove: { type: "string", description: "Call id to remove" },
      draft: { type: "string", enum: ["stop", "demand", "claim"], description: "Draft the stop letter, the demand letter or the small claims statement" } } },
    edits: true,
    guide: "robocalls handles unwanted robocalls, spam calls and texts under the TCPA. Calls from a debt collector are also debt_collectors.",
    run: async (args, ctx) => {
      const R = Robocalls, steps = [];
      if (args.set || args.add || args.log || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = R.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the robocall record"); }
      for (const x of Array.isArray(args.add) ? args.add : []) { const r = R.addCall(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (Array.isArray(args.add) && args.add.length) steps.push(`Added ${args.add.length} call${args.add.length === 1 ? "" : "s"}`);
      if (args.log) { const r = R.importLog(caseData, args.log); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.added} call${r.added === 1 ? "" : "s"} from the log`); }
      if (args.remove) { const r = R.removeCall(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed a call"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftRobocallsDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const s = R.totals(caseData);
      return { result: { record: { ...R.read(caseData), calls: R.flagged(caseData) }, totals: { ...s, low: R.money(s.low), high: R.money(s.high) }, dates: R.dates(caseData), warnings: R.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
