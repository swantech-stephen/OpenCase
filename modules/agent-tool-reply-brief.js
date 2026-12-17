// Agent tool for "Reply to their response" (#647): the same argument map and draft as the window.
(function () {
  AgentTools.register({
    name: "draft_reply_brief",
    description: "After we filed a motion and they filed a response opposing it: a reply brief answering each point they made. Splits their " +
      "response into its points, matches each to the part of our motion it attacks, suggests facts with record cites and authorities from the case, " +
      "records our answer or a concession per point, and drafts the reply within the page limit.",
    parameters: {
      type: "object",
      properties: {
        reply: { type: "string", description: "Reply id (RB1) to work on. Omit with theirResponse to start one; omit both to list replies and their documents." },
        theirResponse: { type: "string", description: "Document ref of their response, e.g. 'Discovery 3' or 'Exhibit 12'" },
        ourMotionDraftId: { type: "string", description: "Id of our motion in Drafts" },
        points: { type: "array", items: { type: "object", properties: { heading: { type: "string" }, text: { type: "string" } } }, description: "Their points, if you split them yourself" },
        servedOn: { type: "string", description: "YYYY-MM-DD their response was served" },
        replyDays: { type: "number" }, pageLimit: { type: "number" },
        point: { type: "string", description: "Point id (P1) to update" },
        decision: { type: "string", enum: ["answer", "concede", "skip"] },
        answer: { type: "string" },
        facts: { type: "array", items: { type: "number" }, description: "Chronology indexes to cite" },
        authorities: { type: "array", items: { type: "string" } },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "To answer their response to our motion with a reply brief, use draft_reply_brief.",
    run: async (args, ctx) => {
      const view = r => ({ id: r.id, their: r.theirTitle, due: ReplyBrief.dueOn(r), pageLimit: r.pageLimit, sections: (r.sections || []).map(s => s.heading),
        points: r.points.map(p => ({ id: p.id, heading: p.heading, text: p.text.slice(0, 600), attacks: (r.sections || [])[p.section]?.heading || "", decision: p.decision, answer: p.answer, facts: p.facts, authorities: p.authorities,
          suggested: ReplyBrief.suggest(caseData, p, { ourText: ((caseData.drafts || []).find(d => d.id === r.ourDraftId) || {}).html || "" }) })),
        missing: ReplyBrief.missing(r) });
      if (!args.reply && !args.theirResponse && !(args.points || []).length) {
        return { result: { replies: ReplyBrief.list(caseData).map(r => ({ id: r.id, their: r.theirTitle, points: r.points.length })), theirDocuments: MotionBuilder.motionChoices(caseData).slice(0, 20), ourDrafts: (caseData.drafts || []).map(d => ({ id: d.id, title: d.title })).slice(-20) }, step: { text: "Listed replies and documents" } };
      }
      const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
      let id = args.reply;
      if (!id) {
        const out = startReplyBrief({ theirRef: args.theirResponse || "", ourDraftId: args.ourMotionDraftId || "", servedOn: args.servedOn, replyDays: args.replyDays, pageLimit: args.pageLimit, points: args.points });
        if (out.error) return ctx.fail(out.error);
        id = out.reply.id;
      } else if (!ReplyBrief.find(caseData, id)) return ctx.fail(`No reply ${id}.`);
      ReplyBrief.set(caseData, id, Object.fromEntries(["servedOn", "replyDays", "pageLimit"].filter(k => args[k] != null && args.reply).map(k => [k, args[k]])));
      if (args.point) {
        const fields = {};
        ["decision", "answer", "facts", "authorities"].forEach(k => { if (args[k] != null) fields[k] = args[k]; });
        const out = ReplyBrief.setPoint(caseData, id, args.point, fields);
        if (out.error) return ctx.fail(out.error);
      }
      saveCaseState();
      const drafted = args.draft ? draftReplyBrief(id) : null;
      if (typeof renderReplyBrief === "function") renderReplyBrief();
      const r = ReplyBrief.find(caseData, id);
      return { result: { ...view(r), drafted, note: "Check the court's local rules for the reply deadline and page limit. Drafts only." },
        step: { text: drafted ? `Drafted ${drafted.title} (~${drafted.pages} pages)` : `${r.id}: ${r.points.length} points` } };
    }
  });
})();
