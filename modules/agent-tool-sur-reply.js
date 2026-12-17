// Agent tool for sur-replies and supplemental authority (#711): same comparison, record and drafts as the window.
(function () {
  AgentTools.register({
    name: "sur_reply",
    description: "When their reply brief raises new arguments, exhibits or cases that weren't in their motion: find what's new, answer it, and draft the motion for leave " +
      "to file a sur-reply with the proposed sur-reply. Also a notice of supplemental authority (or FRAP 28(j) letter) for a new decision that came out while a motion is pending.",
    parameters: {
      type: "object",
      properties: {
        motionRef: { type: "string", description: "Their motion: a document ref from list_documents" }, replyRef: { type: "string", description: "Their reply brief: a document ref" },
        answers: { type: "array", items: { type: "object", properties: { index: { type: "integer" }, keep: { type: "boolean" }, answer: { type: "string" } }, required: ["index"] } },
        addAuthority: { type: "object", properties: { cite: { type: "string" }, decidedOn: { type: "string", description: "YYYY-MM-DD" }, pages: { type: "string" }, reason: { type: "string" } }, required: ["cite"] },
        appeal: { type: "boolean", description: "The case is on appeal (FRAP 28(j) letter)" },
        draft: { type: "string", enum: ["leave", "notice"], description: "leave: the motion for leave and proposed sur-reply; notice: supplemental authority for the last decision added" }
      }
    },
    edits: true,
    subagents: true,
    guide: "When their reply brief raises something new, use sur_reply with motionRef and replyRef; for a new decision during briefing, sur_reply addAuthority with draft notice.",
    run: async (args, ctx) => {
      const S = SurReply;
      const touches = args.motionRef || args.replyRef || (args.answers || []).length || args.addAuthority || args.appeal != null || args.draft;
      let drafted = null, found = null;
      if (touches) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (args.motionRef || args.replyRef) {
          found = findSurReplyPoints({ motionRef: args.motionRef || "", replyRef: args.replyRef || "" });
          if (found.error) return ctx.fail(found.error);
        }
        if (args.appeal != null) S.set(caseData, { appeal: !!args.appeal });
        for (const a of args.answers || []) S.setPoint(caseData, a.index, a);
        if (args.addAuthority) { const out = S.addAuthority(caseData, args.addAuthority); if (out.error) return ctx.fail(out.error); }
        if (args.draft) drafted = draftSurReply(args.draft, Math.max(0, S.state(caseData).authorities.length - 1));
        saveCaseState();
      }
      return { result: { ...S.state(caseData), warnings: S.warnings(caseData), drafted, note: "Points are found by comparing the texts; check each one. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted ${drafted.title}` : found ? `Found ${found.points.length} possibly new points in their reply` : "Checked the sur-reply" } };
    }
  });
})();
