// Agent tool for venue (#670): the same check of where the case can be brought, the waiver warning and the motion as the window.
(function () {
  AgentTools.register({
    name: "check_venue",
    description: "Move the case: is it in the right county or district (venue)? Records where each defendant lives and where the events happened, " +
      "lists the places the case can be brought, warns about waiving a venue objection, and drafts a motion to transfer or change venue.",
    parameters: {
      type: "object",
      properties: {
        current: { type: "string" }, proposed: { type: "string" }, respondedOn: { type: "string" }, objectedOn: { type: "string" },
        basis: { type: "string", enum: ["improper", "convenience"] },
        defendants: { type: "array", items: { type: "object", properties: { name: { type: "string" }, place: { type: "string" }, state: { type: "string" }, corporation: { type: "boolean" } } } },
        events: { type: "array", items: { type: "string" } },
        reasons: { type: "array", items: { type: "string" } },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "For whether the case is in the right county or district, or moving it (venue, transfer), use check_venue.",
    run: async (args, ctx) => {
      const fields = Object.fromEntries(["current", "proposed", "respondedOn", "objectedOn", "basis", "defendants", "events", "reasons"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        Venue.set(caseData, fields);
        if (args.draft) { drafted = draftVenueMotion(); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      const v = Venue.state(caseData), law = vnLaw();
      if (!v.defendants.length) v.defendants = Venue.defendantsFrom(caseData);
      const role = getDocumentContext().activeRole || "Plaintiff";
      return { result: { ...v, ...Venue.assess(caseData, { law }), warnings: Venue.warnings(caseData, { law, role }), drafted,
        note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? "Drafted the motion to transfer venue" : "Checked venue" } };
    }
  });
})();
