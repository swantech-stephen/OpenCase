// Agent tool for a change of address or contact info (#776), the same as Change of address in the menu
(function () {
  AgentTools.register({
    name: "change_of_address",
    description: "I moved or have a new address, phone or email: update the contact info used in every draft's signature block, tell the court and the other side with a notice of change of address, and track filing, service and the e-filing account.",
    parameters: { type: "object", properties: {
      address: { type: "string", description: "New mailing address" }, phone: { type: "string" }, email: { type: "string" }, effectiveOn: { type: "string", description: "YYYY-MM-DD" },
      filedOn: { type: "string" }, servedOn: { type: "string" },
      done: { type: "object", description: `{ ${Object.keys(ContactChange.OTHER_STEPS).join("|")}: true }` },
      draft: { type: "boolean", description: "Draft the notice" } } },
    edits: true,
    guide: "change_of_address records a new address, phone or email and drafts the notice to the court.",
    run: async (args, ctx) => {
      const newInfo = ["address", "phone", "email", "effectiveOn"].filter(k => args[k] !== undefined);
      const progress = ["filedOn", "servedOn", "done"].filter(k => args[k] !== undefined);
      if (newInfo.length || progress.length || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      let recorded = null;
      if (newInfo.some(k => k !== "effectiveOn")) {
        const r = ContactChange.record(caseData, Object.fromEntries(newInfo.map(k => [k, args[k]])));
        if (r.error) return ctx.fail(r.error);
        recorded = r.change.id;
      }
      if (progress.length) {
        const c = ContactChange.latest(caseData);
        if (!c) return ctx.fail("No change recorded yet.");
        const r = ContactChange.update(caseData, c.id, Object.fromEntries(progress.map(k => [k, args[k]])));
        if (r.error) return ctx.fail(r.error);
      }
      if (recorded || progress.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftContactChange(); if (r.error) return ctx.fail(r.error); drafted = r.title; }
      const c = ContactChange.latest(caseData);
      return { result: { onFile: ContactChange.current(caseData), latest: c, checklist: ContactChange.checklist(c, { watching: ccWatching() }), warnings: ContactChange.warnings(caseData), drafted },
        step: drafted ? { text: `Drafted "${drafted}"` } : recorded ? { text: "Saved the new contact info" } : progress.length ? { text: "Updated the change of address" } : undefined };
    }
  });
})();
