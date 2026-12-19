// Agent tool for pretrial disclosures (#774), the same as Pretrial disclosures in the menu
(function () {
  AgentTools.register({
    name: "pretrial_disclosures",
    description: "Pretrial disclosures: list for the other side, before trial, the witnesses you will call or may call (with address and phone), the deposition testimony you will read, and the exhibits you expect to offer or may offer (Rule 26(a)(3)). Due dates, objections to their list, what's missing, and draft it.",
    parameters: { type: "object", properties: {
      trialOn: { type: "string", description: "Trial date YYYY-MM-DD" }, dueOn: { type: "string", description: "Due date the court set, if any" },
      servedOn: { type: "string" }, theirsServedOn: { type: "string" }, objectionsServedOn: { type: "string" },
      witnesses: { type: "object", description: "{ personId: will|may|impeach|no }" },
      exhibits: { type: "object", description: "{ trial exhibit label like P-1: will|may|impeach }" },
      draft: { type: "boolean", description: "Draft the disclosures" } } },
    edits: true,
    rules: ["US", "GA"],
    guide: "pretrial_disclosures lists witnesses, deposition testimony and exhibits before trial and drafts the disclosures.",
    run: async (args, ctx) => {
      const fields = {};
      ["trialOn", "dueOn", "servedOn", "theirsServedOn", "objectionsServedOn", "witnesses", "exhibits"].forEach(k => { if (args[k] !== undefined) fields[k] = args[k]; });
      if (Object.keys(fields).length || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (Object.keys(fields).length) { const r = PretrialDisclosures.set(caseData, fields); if (r.error) return ctx.fail(r.error); saveCaseState(); }
      let drafted = null;
      if (args.draft) { const r = draftPretrialDisclosures(); if (r.error) return ctx.fail(r.error); drafted = r.title; }
      const PD = PretrialDisclosures, law = lawGaUs();
      return { result: { trialOn: PD.trialOn(caseData), dueOn: PD.dueOn(caseData, { law }), objectionsDue: PD.objectionsDue(caseData, { law }),
        witnesses: PD.witnesses(caseData).map(w => ({ id: w.id, name: w.name, role: w.role, plan: w.choice, hasContact: !!w.contact })),
        depositions: PD.depositions(caseData), exhibits: PD.exhibits(caseData).map(x => ({ label: x.label, name: x.name, plan: x.choice })),
        checklist: PD.checklist(caseData, { law }), warnings: PD.warnings(caseData, { law }), drafted },
        step: drafted ? { text: `Drafted "${drafted}"` } : Object.keys(fields).length ? { text: "Updated the pretrial disclosures" } : undefined };
    }
  });
})();
