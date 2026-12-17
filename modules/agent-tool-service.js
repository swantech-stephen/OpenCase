// Agent tools for the service record (issue #312): read it with what's missing, and record service, the same as the
// Service of papers window (open-service-log.js).
(function () {
  AgentTools.register({
    name: "list_service",
    description: "Reads the service record (who was served with which paper, how, when, where, by whom, and the return of service) and what's missing: whether each defendant or party was served yet with the complaint and summons, and papers with no service date.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "list_service shows how each paper was served and what service is missing.",
    run: async () => ({ result: { ok: true, records: ServiceLog.list(caseData).map(e => ({ ...e, proof: e.proof ? journalExhibitLabel(e.proof) : "" })), missing: ServiceLog.gaps(caseData).map(g => g.text) } })
  });

  AgentTools.register({
    name: "record_service",
    description: "Records service of a paper, like Record service in the Service of papers window: read it from a return of service, affidavit, or certificate of service. " +
      "Service on us also dates the undated papers of that kind so their deadlines count from it. Give id to change an existing record.",
    parameters: { type: "object", properties: {
      id: { type: "string" },
      direction: { type: "string", enum: ["by-us", "on-us"] },
      kind: { type: "string", enum: ServiceLog.KINDS.map(k => k.id) },
      paper: { type: "string" }, party: { type: "string", description: "Who was served" },
      method: { type: "string", enum: ServiceLog.METHODS.map(m => m.id) },
      on: { type: "string", description: "YYYY-MM-DD" }, by: { type: "string" }, where: { type: "string" },
      proof: { type: "string", description: "The exhibit with the return of service, such as Exhibit 4" }, note: { type: "string" } }, required: ["party"] },
    edits: true,
    guide: "record_service records how a paper was served (from a return of service or certificate of service); only record what the document says.",
    run: async (args, ctx) => {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const fields = { ...args };
      if (args.proof) {
        const ex = CaseDocs.exhibits(caseData).find(x => String(x.id).toLowerCase() === String(args.proof).trim().toLowerCase());
        if (!ex) return ctx.fail(`No ${args.proof} in the case.`);
        fields.proof = journalExhibitUid(ex);
      }
      const out = recordService(fields, args.id || null);
      if (out.error) return ctx.fail(out.error);
      const text = `Service ${out.entry.id}: ${out.entry.paper} on ${out.entry.party}${out.entry.on ? `, ${out.entry.on}` : ""}${out.dated ? ` (dated ${out.dated} papers)` : ""}`;
      return { result: { ok: true, id: out.entry.id, dated: out.dated }, step: { text } };
    }
  });
})();
