// Agent tools for court rules (#529), the same as the Court rules window and the editor's Court rules check
(function () {
  AgentTools.register({
    name: "check_court_rules",
    description: "Checks a draft against the court's rules: page and word limits, font, font size, line spacing and required sections (certificate of conference, proposed order) from the local rules or judge's standing order. Also lists the rules entered, or suggests rules found in a local rules document (doc).",
    parameters: { type: "object", properties: {
      draft_id: { type: "string", description: "Draft to check; the open or newest draft if left out" },
      doc: { type: "string", description: "A document id or name to read rules from (suggestions only)" } } },
    edits: false,
    guide: "check_court_rules checks a draft's length and format against the court's local rules and standing order.",
    run: async (args, ctx) => {
      if (args.doc) { const s = suggestCourtRules(args.doc); return s.error ? ctx.fail(s.error) : { result: s }; }
      const rules = CourtRules.list(caseData);
      if (!(caseData.drafts || []).length) return { result: { rules } };
      const out = checkDraftCourtRules(args.draft_id);
      return out.error ? ctx.fail(out.error) : { result: { rules, ...out, results: out.results.map(r => ({ rule: r.rule.id, ok: r.ok, message: r.message })) } };
    }
  });
  AgentTools.register({
    name: "add_court_rule",
    description: "Adds one court rule (page limit, word limit, font, font size, spacing, must include) with its source, after the person agrees, or removes one (remove: id).",
    parameters: { type: "object", properties: {
      kind: { type: "string", enum: Object.keys(CourtRules.KINDS) }, filingType: { type: "string", enum: Object.keys(CourtRules.FILING_TYPES) },
      max: { type: "number" }, min: { type: "number" }, value: { type: "string" },
      source: { type: "string", description: "e.g. LR 7.1(D)" }, quote: { type: "string", description: "The rule's exact words" },
      remove: { type: "string" } } },
    edits: true,
    guide: "add_court_rule records a court's page limit, format or required section.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.remove) return removeCourtRule(args.remove) ? { result: { ok: true }, step: { text: `Removed ${args.remove}` } } : ctx.fail("No such rule.");
      const out = addCourtRule(args);
      return out.error ? ctx.fail(out.error) : { result: { ok: true, id: out.rule.id }, step: { text: `Court rule ${out.rule.id}` } };
    }
  });
})();
