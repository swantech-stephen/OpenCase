// Agent tool for asking for a hearing on a motion, the same as the Ask for a hearing window (open-hearing-requests.js).
(function () {
  AgentTools.register({
    name: "request_hearing",
    description: "Asks the court for a hearing (oral argument) on a motion and gives notice once it's set, like the Ask for a hearing window. " +
      "With no arguments it lists the requests, their checklists and the motions in the drafts. With motion it adds a request (draft: true drafts the Request for Oral Hearing). " +
      "With id and set_date it records the date the court set and adds it to the calendar (notice: true drafts the Notice of Hearing). Nothing is filed.",
    parameters: { type: "object", properties: {
      motion: { type: "string", description: "The motion's title" },
      reason: { type: "string", description: "Why a hearing would help, in the user's own facts" },
      filed_on: { type: "string", description: "YYYY-MM-DD the motion was filed" },
      id: { type: "string", description: "A request's id, to set its date" },
      set_date: { type: "string", description: "YYYY-MM-DD the court set" },
      set_time: { type: "string" }, location: { type: "string" },
      draft: { type: "boolean" }, notice: { type: "boolean" } } },
    edits: true,
    guide: "request_hearing drafts a Request for Oral Hearing for a motion, records the date the court sets (on the calendar) and drafts the Notice of Hearing; it files nothing.",
    run: async (args, ctx) => {
      const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      if (!args.motion && !args.id) {
        return { result: { ok: true, rule: HearingRequests.rule(caseData), motions: HearingRequests.motions(caseData),
          requests: HearingRequests.list(caseData).map(r => ({ id: r.id, motion: r.motion, status: r.status, setDate: r.setDate,
            todo: HearingRequests.checklist(caseData, r, { now: today }).filter(c => !c.ok).map(c => c.text) })) } };
      }
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      let r;
      if (args.id) {
        r = HearingRequests.find(caseData, args.id);
        if (!r) return ctx.fail(`No hearing request ${args.id}. Call with no arguments to list them.`);
      } else {
        const res = HearingRequests.add(caseData, { motion: args.motion, reason: args.reason || "", filedOn: args.filed_on || "" });
        if (res.error) return ctx.fail(res.error);
        r = res.request;
      }
      if (args.set_date) {
        const out = HearingRequests.setHearing(caseData, r.id, { date: args.set_date, time: args.set_time || "", location: args.location || "" });
        if (out.error) return ctx.fail(out.error);
      }
      if (args.draft) draftHearingRequest(r.id);
      if (args.notice && r.setDate) draftHearingNotice(r.id);
      saveCaseState();
      renderAll?.();
      return { result: { ok: true, id: r.id, status: r.status, setDate: r.setDate, drafted: !!args.draft, notice: !!(args.notice && r.setDate) },
        step: { text: `Hearing request: ${r.motion}${r.setDate ? ` (set ${r.setDate})` : ""}` } };
    }
  });
})();
