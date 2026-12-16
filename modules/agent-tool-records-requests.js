// Agent tools for public records requests (#459), the same as the Public records requests window.
(function () {
  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  AgentTools.register({
    name: "list_records_requests",
    description: "Reads the public records requests (FOIA and state open records) to police, agencies and cities: what each asks for, when it was sent, when the reply is due, and what came back. Also suggests records to request from the chronology.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "list_records_requests shows each FOIA or open-records request and where it stands, plus records the chronology suggests asking for.",
    run: async () => ({
      result: {
        requests: RecordsRequests.list(caseData).map(r => ({ id: r.id, agency: r.agency, law: RecordsRequests.lawOf(r.law).name, records: r.records,
          status: RecordsRequests.status(r, today()).text, reply_due: RecordsRequests.responseDue(r).due, received: (r.received || []).map(u => journalExhibitLabel(u)) })),
        suggestions: RecordsRequests.suggestions(caseData)
      }
    })
  });
  AgentTools.register({
    name: "add_records_request",
    description: "Adds a public records request (FOIA or a state open-records law) to a police department, agency or city, like New records request in the Public records requests window. It is a draft letter for the person to send; nothing is sent. Give id to change one.",
    parameters: { type: "object", properties: {
      id: { type: "string" },
      law: { type: "string", enum: [...Object.keys(RecordsRequests.LAWS), "other"], description: "US for the federal FOIA, or the state" },
      agency: { type: "string" }, contact: { type: "string" },
      records: { type: "array", items: { type: "string" }, description: "Each record or category of records to ask for" },
      dateFrom: { type: "string", description: "YYYY-MM-DD" }, dateTo: { type: "string", description: "YYYY-MM-DD" },
      places: { type: "string" }, people: { type: "string" }, reportNumbers: { type: "string" }, feeWaiver: { type: "boolean" } },
      required: ["agency", "records"] },
    edits: true,
    guide: "add_records_request drafts a FOIA or open-records request for the person to review and send; it sends nothing.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const { id, ...fields } = args;
      if (!fields.law && !id) fields.law = recordsRequestDefaultLaw();
      const out = saveRecordsRequest(fields, id || null);
      if (out.error) return ctx.fail(out.error);
      return { result: { ok: true, id: out.request.id }, step: { text: `Records request ${out.request.id} to ${out.request.agency}` } };
    }
  });
})();
