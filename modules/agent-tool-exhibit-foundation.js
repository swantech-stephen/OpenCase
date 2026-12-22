// Agent tool: exhibit_foundation (issue #346), the same as Motions and trial → Exhibit foundations
AgentTools.register({
  name: "exhibit_foundation",
  description: "What the evidence rules ask for before an exhibit is admitted: the kind of exhibit, the witness who can authenticate it, the questions to ask, how its words come in (hearsay), and what's missing. Without an exhibit it lists every exhibit's gaps. With fields it records the choices.",
  parameters: {
    type: "object",
    properties: {
      exhibit: { type: "string", description: "e.g. 'Exhibit 3'; leave out for the list of all exhibits" },
      type: { type: "string", enum: Object.keys(ExhibitFoundation.TYPES) },
      witness: { type: "string", description: "Name of the person in People who can lay the foundation" },
      hearsay: { type: "string", enum: ExhibitFoundation.HEARSAY.map(h => h.id) },
      date: { type: "string", description: "When the photo, recording or messages were made" },
      notes: { type: "string" },
      gapsOnly: { type: "boolean", description: "For the list: only exhibits with something missing" },
      ...ToolRouter.PAGE_ARGS
    }
  },
  edits: true,
  subagents: true,
  guide: "exhibit_foundation shows or records how each exhibit gets admitted (witness, questions, hearsay); general information, not advice.",
  run: async (args, ctx) => {
    if (!args.exhibit) {
      const r = ExhibitFoundation.report(caseData);
      const p = ToolRouter.page(args.gapsOnly ? r.filter(x => x.gaps.length) : r, args, { limit: 30, tool: "exhibit_foundation", noun: "exhibits", text: x => `${x.label} ${x.typeLabel} ${x.witness} ${x.gaps.join(" ")}` });
      return { result: { ...p.info, total: r.length, withGaps: r.filter(x => x.gaps.length).length, exhibits: p.rows }, step: `Checked the foundations of ${r.length} exhibit${r.length === 1 ? "" : "s"}: ${r.filter(x => x.gaps.length).length} with something missing` };
    }
    const found = DiscoveryAudit.findDocument(caseData, args.exhibit);
    if (!found || found.kind !== "exhibit") return ctx.fail(`No exhibit called "${args.exhibit}".`);
    const fields = {};
    ["type", "hearsay", "date", "notes"].forEach(k => { if (args[k] != null) fields[k] = args[k]; });
    if (args.witness) {
      const p = People.kept(caseData).find(x => [x.name, ...(x.aliases || [])].some(n => n.toLowerCase() === String(args.witness).toLowerCase()));
      if (!p) return ctx.fail(`${args.witness} isn't in People. Add them first.`);
      fields.witness = p.id;
    }
    let b;
    if (Object.keys(fields).length) { { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); } b = setExhibitFoundation(found.doc.id, fields); }
    else b = ExhibitFoundation.build(caseData, found.doc);
    return {
      result: { exhibit: found.doc.id, type: b.typeLabel, authentication: b.authRule, witness: b.witness ? b.witness.name : null, steps: b.steps.map(s => ({ step: s.text, rule: s.rule, done: s.done })), questions: b.questions, hearsay: b.hearsay.filter(h => h.chosen).map(h => h.label)[0] || null, gaps: b.gaps, note: b.rulesNote || undefined },
      step: Object.keys(fields).length ? `Recorded the foundation for ${found.doc.id}` : `Read the foundation for ${found.doc.id}`
    };
  }
});
