// Agent tool for Rule 12 defenses and motions to dismiss (#713): same checklist, waiver warnings and drafts as the window.
(function () {
  AgentTools.register({
    name: "rule_12_defenses",
    description: "Motion to dismiss under Rule 12: the seven defenses (subject-matter or personal jurisdiction, venue, process, service, failure to state a claim, missing party), " +
      "which are waived if left out of the first motion or the answer, judgment on the pleadings, and for the other side, answering their motion to dismiss or amending the complaint within 21 days.",
    parameters: {
      type: "object",
      properties: {
        side: { type: "string", enum: Object.keys(Rule12.SIDES) }, vehicle: { type: "string", enum: Object.keys(Rule12.VEHICLES) },
        defenses: { type: "array", items: { type: "object", properties: { key: { type: "string", enum: Object.keys(Rule12.DEFENSES) }, applies: { type: "string", enum: Object.keys(Rule12.APPLIES) }, raised: { type: "boolean" } }, required: ["key"] } },
        theirMotionOn: { type: "string", description: "YYYY-MM-DD their motion to dismiss was served" }, filedOn: { type: "string", description: "YYYY-MM-DD" }, amendedOn: { type: "string", description: "YYYY-MM-DD" },
        addArgs: { type: "array", items: { type: "object", properties: { ground: { type: "string", enum: Object.keys(Rule12.DEFENSES) }, text: { type: "string" }, response: { type: "string" }, amend: { type: "boolean" } }, required: ["text"] } },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "Before a first motion or answer, use rule_12_defenses so waivable defenses aren't lost; when they move to dismiss, use it with side responding.",
    run: async (args, ctx) => {
      const R = Rule12;
      const fields = Object.fromEntries([["side", "side"], ["vehicle", "vehicle"], ["theirMotionOn", "servedOn"], ["filedOn", "filedOn"], ["amendedOn", "amendedOn"]].filter(([a]) => args[a] != null).map(([a, k]) => [k, args[a]]));
      let drafted = null;
      if (Object.keys(fields).length || (args.defenses || []).length || (args.addArgs || []).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        R.set(caseData, fields);
        for (const d of args.defenses || []) R.setDefense(caseData, d.key, d);
        for (const a of args.addArgs || []) { const out = R.addArg(caseData, a); if (out.error) return ctx.fail(out.error); }
        if (args.draft) drafted = draftRule12();
        saveCaseState();
      }
      const o = r12Opts();
      return { result: { ...R.state(caseData), atRisk: R.atRisk(caseData), amendDue: R.amendDue(caseData, o), warnings: R.warnings(caseData, o), drafted, note: "Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted ${drafted.title}` : "Checked the Rule 12 defenses" } };
    }
  });
})();
