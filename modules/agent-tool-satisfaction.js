// Agent tool for a satisfaction of judgment (#767), the same as Judgment paid: clear the record
(function () {
  AgentTools.register({
    name: "satisfaction_of_judgment",
    description: "The judgment is paid off: file a satisfaction of judgment (full or partial), ask the other side to file one, and cancel the recorded lien, writ, fi. fa. or garnishment. Shows the balance and what's left to clear.",
    parameters: { type: "object", properties: {
      side: { type: "string", enum: Object.keys(Satisfaction.SIDES), description: "creditor if we were paid, debtor if we paid" },
      payoff: { type: "string", description: "An agreed payoff amount, if less than the balance" },
      paidOn: { type: "string" }, demandOn: { type: "string" }, filedOn: { type: "string" },
      addRecord: { type: "object", description: "{ where, kind, recordedOn }: a place the judgment was recorded" },
      cancelRecord: { type: "object", description: "{ id, cancelledOn }" },
      draft: { type: "string", enum: ["full", "partial", "demand"] } } },
    edits: true,
    guide: "satisfaction_of_judgment tracks clearing a paid judgment from the record and drafts the satisfaction or the request for one.",
    run: async (args, ctx) => {
      const fields = {};
      ["side", "payoff", "paidOn", "demandOn", "filedOn"].forEach(k => { if (args[k] !== undefined) fields[k] = args[k]; });
      const changes = Object.keys(fields).length || args.addRecord || args.cancelRecord || args.draft;
      if (changes) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (Object.keys(fields).length) { const r = Satisfaction.set(caseData, fields); if (r.error) return ctx.fail(r.error); }
      if (args.addRecord) { const r = Satisfaction.addRecord(caseData, args.addRecord); if (r.error) return ctx.fail(r.error); }
      if (args.cancelRecord) { const r = Satisfaction.editRecord(caseData, args.cancelRecord.id, { cancelledOn: args.cancelRecord.cancelledOn || new Date().toISOString().slice(0, 10) }); if (r.error) return ctx.fail(r.error); }
      if (changes) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftSatisfaction(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; }
      const st = Satisfaction.standing(caseData), money = JudgmentCollection.money;
      return { result: { satisfaction: Satisfaction.state(caseData), judgment: money(st.judgment), paid: money(st.paid), balance: money(st.balance), paidInFull: st.paidInFull,
        checklist: Satisfaction.checklist(caseData), warnings: Satisfaction.warnings(caseData, { law: (getDocumentContext().jurisdiction || {}).id || "US" }), drafted },
        step: drafted ? { text: `Drafted "${drafted}"` } : changes ? { text: "Updated the satisfaction of judgment" } : undefined };
    }
  });
})();
