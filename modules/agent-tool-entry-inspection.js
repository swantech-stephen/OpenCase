// Agent tool for inspecting a place or thing (#766), the same as Discovery → Inspect a place or thing
(function () {
  AgentTools.register({
    name: "entry_inspection",
    rules: ["US", "GA"],
    description: "Request to enter land or a building, or to inspect, measure, photograph, test or sample a vehicle, machine or other thing the other side has (Rule 34 inspection, site visit, entry on land): add or update one, track their answer and the visit, and draft the request.",
    parameters: { type: "object", properties: {
      id: { type: "string", description: "An existing inspection, e.g. I1; leave out to add one" },
      what: { type: "string" }, kind: { type: "string", enum: Object.keys(EntryInspection.KINDS) }, controlledBy: { type: "string" }, nonParty: { type: "boolean" },
      address: { type: "string" }, actions: { type: "array", items: { type: "string", enum: Object.keys(EntryInspection.ACTIONS) } }, destructive: { type: "boolean" },
      date: { type: "string" }, time: { type: "string" }, hours: { type: "number" }, attendees: { type: "string" },
      servedOn: { type: "string" }, response: { type: "string", enum: Object.keys(EntryInspection.RESPONSES) }, counterDate: { type: "string" },
      doneOn: { type: "string" }, notes: { type: "string" }, draft: { type: "boolean", description: "Draft the request" } } },
    edits: true,
    guide: "entry_inspection plans and drafts a request to inspect a place or thing.",
    run: async (args, ctx) => {
      const keys = ["what", "kind", "controlledBy", "nonParty", "address", "actions", "destructive", "date", "time", "hours", "attendees", "servedOn", "response", "counterDate", "doneOn", "notes"];
      const fields = {};
      keys.forEach(k => { if (args[k] !== undefined) fields[k] = args[k]; });
      const today = new Date().toISOString().slice(0, 10), law = lawGaUs();
      if (!args.id && !Object.keys(fields).length) {
        return { result: { inspections: EntryInspection.list(caseData).map(i => ({ ...i, status: EntryInspection.status(i, today), answerDue: EntryInspection.answerDue(i) })) } };
      }
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const r = args.id ? (Object.keys(fields).length ? EntryInspection.edit(caseData, args.id, fields) : { inspection: EntryInspection.find(caseData, args.id) }) : EntryInspection.add(caseData, fields);
      if (r.error || !r.inspection) return ctx.fail(r.error || `No inspection ${args.id}.`);
      saveCaseState();
      let drafted = null;
      if (args.draft) { const d = draftEntryInspection(r.inspection.id); if (d.error) return ctx.fail(d.error); drafted = d.title; }
      const i = r.inspection;
      return { result: { inspection: i, status: EntryInspection.status(i, today), answerDue: EntryInspection.answerDue(i), warnings: EntryInspection.warnings(caseData, i, { law, today }), drafted },
        step: { text: drafted ? `Drafted "${drafted}"` : `${args.id ? "Updated" : "Added"} inspection ${i.id}: ${i.what}` } };
    }
  });
})();
