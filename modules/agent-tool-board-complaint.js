// Agent tool for a complaint to a state licensing board, the same as Licensing board complaint in the menu (#931)
(function () {
  AgentTools.register({
    name: "board_complaint",
    description: "File a complaint with a state licensing board about a licensed professional: a contractor, real estate agent, lawyer (bar grievance), doctor (medical board), nurse, dentist, therapist, accountant, car dealer or insurance agent. " +
      "Records who, the license number and board, what happened (copied from the chronology or typed), the exhibits to attach and the status; notes recovery funds, client protection funds and dealer bonds; " +
      "drafts the complaint, a cover letter listing attachments and a fund claim.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ profession: contractor|realestate|lawyer|doctor|nurse|dentist|therapist|accountant|dealer|insurance|other, name, business, license, state, board, harm (dollars), notes }" },
      add_events: { type: "array", items: { type: "object" }, description: "[{ date: YYYY-MM-DD (optional), text }]" },
      pull_timeline: { type: "string", description: "Copy chronology entries into what happened; give a word to copy only entries with it, or \"all\"" },
      attach: { type: "array", items: { type: "string" }, description: "Exhibit ids to attach, like \"Exhibit 3\"" },
      add_status: { type: "array", items: { type: "object" }, description: "[{ date, step: filed|ack|more|sent|interview|decision|other, note }]" },
      remove: { type: "string", description: "id of an event or status entry" },
      draft: { type: "string", enum: ["complaint", "cover", "fund"] } } },
    edits: true,
    guide: "board_complaint builds a licensing board complaint from the chronology and exhibits, tracks its status, and drafts it.",
    run: async (args, ctx) => {
      const B = BoardComplaint, steps = [];
      if (args.set || args.add_events || args.pull_timeline || args.attach || args.add_status || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = B.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the complaint"); }
      for (const x of Array.isArray(args.add_events) ? args.add_events : []) { const r = B.addEvent(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_events?.length) steps.push(`Added ${args.add_events.length} event${args.add_events.length === 1 ? "" : "s"}`);
      if (args.pull_timeline) { const r = B.pullTimeline(caseData, { word: /^all$/i.test(args.pull_timeline) ? "" : args.pull_timeline }); steps.push(`Copied ${r.added} from the chronology`); }
      for (const x of Array.isArray(args.attach) ? args.attach : []) { const r = B.setAttached(caseData, x, true); if (r.error) return ctx.fail(r.error); }
      if (args.attach?.length) steps.push(`Attached ${args.attach.length} exhibit${args.attach.length === 1 ? "" : "s"}`);
      for (const x of Array.isArray(args.add_status) ? args.add_status : []) { const r = B.addStep(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_status?.length) steps.push("Updated the status");
      if (args.remove) { const r = B.removeEvent(caseData, args.remove); if (r.error) { const s = B.removeStep(caseData, args.remove); if (s.error) return ctx.fail(s.error); } steps.push("Removed an entry"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftBoardComplaintDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: B.read(caseData), status: B.status(caseData), exhibits: B.exhibits(caseData), warnings: B.warnings(caseData), drafted, note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
