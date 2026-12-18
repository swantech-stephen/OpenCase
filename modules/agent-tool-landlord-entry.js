// Agent tool for landlord entry, the same as Landlord entry in the menu (#1011)
(function () {
  AgentTools.register({
    name: "landlord_entry",
    description: "Landlord entering a rented home without notice or permission, at odd hours, or repeatedly after a complaint (privacy, quiet enjoyment, harassment). " +
      "Logs each entry with the notice given, flags short-notice and odd-hour entries, and drafts a letter asking for proper notice, an entry log for court or a housing office complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ landlord, address, state, noticeHours, complainedOn, letterOn, replyDays }" },
      add_entry: { type: "object", description: "{ date, time: HH:MM, noticeAt: YYYY-MM-DDTHH:MM (when told), noticeHow: none|verbal|text|email|written|posted, reason: repair|inspection|showing|emergency|none|other, who, permission: yes|no|absent, what }" },
      update_entry: { type: "object", description: "{ id: E1, ...any add_entry field }" },
      draft: { type: "string", enum: ["notice", "log", "housing"] } } },
    edits: true,
    guide: "landlord_entry logs landlord entries, flags missing notice, and drafts a notice request, an entry log or a housing complaint.",
    run: async (args, ctx) => {
      const L = LandlordEntry, steps = [];
      if (args.set || args.add_entry || args.update_entry || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = L.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the rental"); }
      if (args.add_entry) { const r = L.addEntry(caseData, args.add_entry); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_entry) { const { id, ...f } = args.update_entry; const r = L.updateEntry(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftLandlordEntryDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: L.read(caseData), analysis: L.analysis(caseData), warnings: L.warnings(caseData), drafted, note: "Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
