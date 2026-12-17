// Agent tools for Rule 11 (#522), the same as Rule 11 check in the document editor and the Rule 11 window.
(function () {
  AgentTools.register({
    name: "rule_eleven_check",
    rules: ["US", "GA"],
    description: "Checks a draft before filing, Rule 11 style: lists factual statements with no evidence cited (and not marked on information and belief), requests that name no rule, and whether its case citations were checked. Defaults to the open or newest draft.",
    parameters: { type: "object", properties: { draft: { type: "string", description: "Draft id or title" } } },
    edits: false,
    guide: "rule_eleven_check finds unsupported facts and requests in a draft before it is filed.",
    run: async (args, ctx) => {
      const d = args.draft ? (caseData.drafts || []).find(x => x.id === args.draft || String(x.title).toLowerCase() === String(args.draft).toLowerCase()) : null;
      if (args.draft && !d) return ctx.fail ? ctx.fail(`No draft "${args.draft}".`) : { error: `No draft "${args.draft}".` };
      const r = rule11CheckDraft(d ? d.id : null);
      if (r.error) return ctx.fail ? ctx.fail(r.error) : { error: r.error };
      return { result: { draft: r.draft.title, summary: r.summary, citations: r.cases.text, unsupported: r.items.filter(i => !i.ok).map(i => ({ kind: i.kind, text: i.text, fix: i.fix })) } };
    }
  });
  AgentTools.register({
    name: "rule_eleven_safe_harbor",
    rules: ["US", "GA"],
    description: "Works on a safe-harbor notice (Rule 11, or O.C.G.A. § 9-15-14 in Georgia) about one of their filings with no basis: add one (filing, reasons), mark the letter served (logs it and calendars the 21-day safe harbor), mark it withdrawn, or draft the motion for sanctions. Nothing is sent or filed.",
    parameters: { type: "object", properties: {
      action: { type: "string", enum: ["add", "served", "withdrawn", "draft_motion"] },
      id: { type: "string", description: "Notice id (S1…) for served, withdrawn or draft_motion" },
      filing: { type: "string" }, filedOn: { type: "string" },
      reasons: { type: "array", items: { type: "string", enum: Object.keys(RuleEleven.REASONS) } },
      details: { type: "string" }, date: { type: "string", description: "YYYY-MM-DD served" } }, required: ["action"] },
    edits: true,
    subagents: false,
    guide: "rule_eleven_safe_harbor records a safe-harbor notice about their filing and drafts the motion; it sends nothing.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.action === "add") {
        const out = saveRule11Notice({ filing: args.filing, filedOn: args.filedOn, reasons: args.reasons || [], details: args.details });
        return out.error ? ctx.fail(out.error) : { result: { ok: true, id: out.notice.id }, step: { text: `Safe-harbor notice ${out.notice.id}` } };
      }
      if (args.action === "served") {
        const out = markRule11Served(args.id, args.date);
        return out.error ? ctx.fail(out.error) : { result: { ok: true, fileAfter: out.fileAfter }, step: { text: `Logged the safe-harbor letter ${args.id}` } };
      }
      if (args.action === "withdrawn") {
        const out = RuleEleven.setWithdrawn(caseData, args.id, true);
        if (out.error) return ctx.fail(out.error);
        saveCaseState(); renderAll();
        return { result: { ok: true } };
      }
      const out = draftRule11Motion(args.id);
      return out.error ? ctx.fail(out.error) : { result: { ok: true, draft: out.draft.title }, step: { text: `Drafted ${out.draft.title}` } };
    }
  });
})();
