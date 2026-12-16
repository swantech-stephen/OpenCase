// Agent tool for asking for more time (an extension or a continuance), the same as the Ask for more time window (open-more-time.js).
(function () {
  AgentTools.register({
    name: "ask_for_more_time",
    description: "Asks for more time: an extension of a deadline (responses, a brief, the answer) or a continuance of a hearing, like the Ask for more time window. " +
      "With no arguments it lists the open deadlines and hearings and the requests so far. With target_key, reason and new_date it adds a request; " +
      "draft: true also drafts the motion and a proposed order (and letter: true the letter asking the other side to agree). Nothing is filed.",
    parameters: { type: "object", properties: {
      target_key: { type: "string", description: "The key of a deadline or hearing from the list" },
      new_date: { type: "string", description: "YYYY-MM-DD" },
      reason: { type: "string", description: "Why more time is needed, in the user's own facts" },
      draft: { type: "boolean" }, letter: { type: "boolean" } } },
    edits: true,
    guide: "ask_for_more_time lists deadlines and hearings and drafts an extension or continuance motion with a proposed order; it files nothing.",
    run: async (args, ctx) => {
      const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      const targets = MoreTime.targets(caseData, { now: today });
      if (!args.target_key) {
        return { result: { ok: true, rule: MoreTime.rule(caseData), targets: targets.map(t => ({ key: t.key, kind: t.kind, label: t.label, due: t.due })),
          requests: MoreTime.list(caseData).map(r => ({ id: r.id, for: r.target.label, due: r.target.due, newDate: r.newDate, consent: r.consent, status: r.status })) } };
      }
      const target = targets.find(t => t.key === args.target_key);
      if (!target) return ctx.fail(`No open deadline or hearing with key ${args.target_key}. Call with no arguments to list them.`);
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const res = MoreTime.add(caseData, { target, newDate: args.new_date || "", reason: args.reason || "" });
      if (res.error) return ctx.fail(res.error);
      if (args.letter) draftMoreTimeLetter(res.request.id);
      if (args.draft) draftMoreTimeMotion(res.request.id);
      saveCaseState();
      return { result: { ok: true, id: res.request.id, title: MoreTime.title(res.request), drafted: !!args.draft, letter: !!args.letter },
        step: { text: `${MoreTime.title(res.request)}: ${target.label}` } };
    }
  });
})();
