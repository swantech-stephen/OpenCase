// Agent tool for a protective order for stalking or family violence (#715): same incidents, relief, dates and petition as the window.
(function () {
  AgentTools.register({
    name: "protective_order_petition",
    description: "Ask a court for a protective order (restraining order) against someone stalking, threatening or abusing me (family violence, dating violence or stalking): " +
      "pick incidents from the incident journal, the relief wanted (stay away, no contact, custody, the home), track the temporary ex parte order, hearing, service and end date, show hotlines, and draft the petition.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: Object.keys(CivilProtection.KINDS) }, relationship: { type: "string", enum: Object.keys(CivilProtection.RELATIONSHIPS) },
        respondent: { type: "string", description: "Who the order is against" },
        incidents: { type: "array", items: { type: "string" }, description: "Incident journal entry ids" },
        relief: { type: "array", items: { type: "string", enum: Object.keys(CivilProtection.RELIEF) } },
        filedOn: { type: "string", description: "YYYY-MM-DD" }, exParte: { type: "string", enum: Object.keys(CivilProtection.EXPARTE) }, exParteOn: { type: "string" },
        hearingOn: { type: "string" }, servedOn: { type: "string" }, outcome: { type: "string", enum: Object.keys(CivilProtection.OUTCOMES) }, expiresOn: { type: "string" },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "When someone needs protection from abuse or stalking, use protective_order_petition: show the hotlines first, pick journal incidents, then draft the petition.",
    run: async (args, ctx) => {
      const C = CivilProtection, keys = ["kind", "relationship", "respondent", "incidents", "relief", "filedOn", "exParte", "exParteOn", "hearingOn", "servedOn", "outcome", "expiresOn"];
      const fields = Object.fromEntries(keys.filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        C.set(caseData, fields);
        if (args.draft) drafted = draftProtectionPetition();
        saveCaseState();
      }
      const o = cpOpts(), journal = (caseData.journal || []).map(j => ({ id: j.id, at: j.at, text: String(j.text).slice(0, 200), attached: (j.exhibits || []).length }));
      return { result: { ...C.state(caseData), resources: C.resources(o), hearingBy: C.hearingBy(caseData, o), reliefAvailable: C.reliefFor(C.state(caseData).kind), journal,
        warnings: C.warnings(caseData, o), drafted, note: "Drafts only; courts often require their own form. This is information, not legal advice." },
        step: { text: drafted ? "Drafted a petition for a protective order" : "Checked the protective order petition" } };
    }
  });
})();
