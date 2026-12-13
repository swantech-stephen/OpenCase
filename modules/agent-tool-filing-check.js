// Agent tool: check_filings. What Case → Check against filings does (check-filings.js): every request, response
// and complaint fact compared with the filed documents, word for word. Fixes wait for the user unless the agent
// is told to accept them; questions come back for the agent to put to the user.
(function () {
  const KINDS = { admissions: "admissions", interrogatories: "interrogatories", documentRequests: "documentRequests" };
  AgentTools.register({
    name: "check_filings",
    description: "Checks the case file against the filed documents (complaint, answer, discovery and responses): each request's wording, each response " +
      "and its status, duplicates, and anything that doesn't make sense. Returns proposed fixes (the filing's exact words, from the page named) " +
      "and questions. Fixes are only written with accept_fixes; otherwise the user reviews them in Case → Check against filings.",
    parameters: {
      type: "object",
      properties: {
        kinds: { type: "array", items: { type: "string", enum: Object.keys(KINDS) }, description: "Which lists to check: admissions (the chronology's requests and complaint facts), interrogatories, documentRequests. All when left out." },
        accept_fixes: { type: "boolean", description: "Write every proposed fix now. Only when the user asked you to correct things." }
      }
    },
    guide: "check_filings compares every request, response and complaint fact with the filings. Tell the user what's wrong, ask them each question it returns in plain words, and accept fixes only when they asked you to correct things.",
    run: async (args, ctx) => {
      const kinds = Array.isArray(args.kinds) && args.kinds.length ? args.kinds.filter(k => KINDS[k]) : undefined;
      const out = await runFilingCheck({ kinds, outside: ctx.inPool });
      const fixes = out.findings.filter(f => !f.question);
      let applied = 0;
      if (args.accept_fixes && fixes.length) {
        const claim = ctx.claimEdit();
        if (claim && claim.error) return ctx.fail(claim.error);
        applied = fixes.filter(f => acceptFilingFinding(f, { quiet: true })).length;
        if (applied) { saveCaseState(); renderAll(); }
      }
      const left = filingCheckFindings.filter(f => !f.question).length;
      const waiting = filingCheckFindings.length;
      const questions = out.findings.filter(f => f.question);
      return {
        result: {
          checked: out.checked,
          notInAnyFiling: out.unread,
          fixes: fixes.slice(0, 60).map(f => ({ item: f.label, field: f.field, now: f.current, filed: f.proposed, status: f.status, page: f.page, why: f.reason, applied: !!args.accept_fixes && !filingCheckFindings.includes(f) })),
          questions: questions.slice(0, 40).map(f => ({ item: f.label, question: f.reason })),
          note: out.note || (left ? `${left} fix${left === 1 ? "" : "es"} wait for the user: the Review button on this step opens them with Accept and Dismiss.` : "")
        },
        step: {
          text: `Checked ${out.checked} item${out.checked === 1 ? "" : "s"} against the filings: ${fixes.length} fix${fixes.length === 1 ? "" : "es"}${args.accept_fixes ? ` (${applied} made)` : ""}, ${questions.length} question${questions.length === 1 ? "" : "s"}`,
          ...(waiting ? { open: "filing-check" } : {})
        }
      };
    }
  });
})();
