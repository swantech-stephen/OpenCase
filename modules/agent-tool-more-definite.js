// Agent tool for a more definite statement (#691): the same paragraphs, warnings and motion as the window.
(function () {
  AgentTools.register({
    name: "more_definite_statement",
    description: "When a complaint or counterclaim is too vague to answer, ask for a more definite statement (Rule 12(e)). Records the unclear paragraphs and what's missing " +
      "(which defendant, what act, when, which claim against whom, counts that adopt every prior paragraph), the filing and ruling dates, warns about timing, and drafts the motion.",
    parameters: {
      type: "object",
      properties: {
        pleading: { type: "string", enum: Object.keys(MoreDefinite.PLEADINGS) },
        addParagraphs: { type: "array", items: { type: "object", properties: { para: { type: "string" }, problem: { type: "string", enum: Object.keys(MoreDefinite.PROBLEMS) }, detail: { type: "string" } }, required: ["para", "problem"] } },
        filedOn: { type: "string", description: "YYYY-MM-DD" }, ruling: { type: "string", enum: ["", "granted", "denied"] },
        ruledOn: { type: "string", description: "YYYY-MM-DD" }, statementServedOn: { type: "string", description: "YYYY-MM-DD" }, draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "When a pleading is too vague to answer, use more_definite_statement.",
    run: async (args, ctx) => {
      const fields = Object.fromEntries(["pleading", "filedOn", "ruling", "ruledOn", "statementServedOn"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || (args.addParagraphs || []).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        MoreDefinite.set(caseData, fields);
        for (const p of args.addParagraphs || []) { const out = MoreDefinite.addParagraph(caseData, p); if (out.error) return ctx.fail(out.error); }
        if (args.draft) { drafted = draftMoreDefinite(); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      return { result: { ...MoreDefinite.state(caseData), warnings: MoreDefinite.warnings(caseData, mdOpts()), drafted, note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? "Drafted the motion for a more definite statement" : "Checked asking for a more definite statement" } };
    }
  });
})();
