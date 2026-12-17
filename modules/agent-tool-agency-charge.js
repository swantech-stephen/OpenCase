// Agent tool for a job discrimination charge with the EEOC (#780), the same as Job discrimination in the menu
(function () {
  AgentTools.register({
    name: "discrimination_charge",
    description: "Job or workplace discrimination, harassment or retaliation at work: track the EEOC or state agency charge, the 180 or 300 day deadline to file it, the right-to-sue letter and the 90 days to sue, add what happened with dates, and draft the timeline or the statement for the charge.",
    parameters: { type: "object", properties: {
      employer: { type: "string" }, jobTitle: { type: "string" }, current: { type: "boolean", description: "Still works there" },
      bases: { type: "array", items: { type: "string", enum: Object.keys(AgencyCharge.BASES) } },
      stateAgency: { type: "boolean", description: "A state or local agency enforces a similar law (300 days)" },
      federalEmployee: { type: "boolean" },
      act: { type: "object", description: "{ on: YYYY-MM-DD, what, who } something that happened" },
      filedOn: { type: "string" }, chargeNumber: { type: "string" }, rightToSueOn: { type: "string" }, suedOn: { type: "string" },
      draft: { type: "string", enum: ["timeline", "statement"] } } },
    edits: true,
    rules: ["US"],
    guide: "discrimination_charge tracks an EEOC charge, its deadlines and the right-to-sue notice, and drafts the timeline or statement.",
    run: async (args, ctx) => {
      const fields = ["employer", "jobTitle", "current", "bases", "stateAgency", "federalEmployee", "filedOn", "chargeNumber", "rightToSueOn", "suedOn"].filter(k => args[k] !== undefined);
      if (fields.length || args.act || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (fields.length) { const r = AgencyCharge.set(caseData, Object.fromEntries(fields.map(k => [k, args[k]]))); if (r.error) return ctx.fail(r.error); }
      let added = null;
      if (args.act) { const r = AgencyCharge.addAct(caseData, args.act); if (r.error) return ctx.fail(r.error); added = r.act.id; }
      if (fields.length || added) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftAgencyCharge(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; }
      return { result: { charge: AgencyCharge.read(caseData), acts: AgencyCharge.acts(caseData), deadlines: AgencyCharge.deadlines(caseData), checklist: AgencyCharge.checklist(caseData), warnings: AgencyCharge.warnings(caseData), drafted },
        step: drafted ? { text: `Drafted "${drafted}"` } : added ? { text: "Added what happened" } : fields.length ? { text: "Updated the discrimination charge" } : undefined };
    }
  });
})();
