// Agent tools: proposed findings of fact and conclusions of law (#553), the same as Motions & trial →
// Proposed findings and conclusions.
AgentTools.register({
  name: "proposed_findings",
  description: "Show the proposed findings of fact and conclusions of law built from the proof chart (bench trial, after a hearing): numbered findings with their sources, conclusions citing them, and the elements not proved yet.",
  parameters: { type: "object", properties: {} },
  edits: false,
  guide: "proposed_findings: findings of fact and conclusions of law from the proof chart, with what isn't proved yet",
  run: async (args, ctx) => {
    const r = Findings.build(ctx.caseData);
    if (r.empty) return { result: { note: "No claims with elements on the case board yet; add elements and connect the evidence first." }, step: "Findings: nothing to build from" };
    return { result: { text: Findings.text(r), gaps: r.gaps, skipped: r.skipped }, step: `Findings: ${r.findings.length} findings, ${r.conclusions.length} conclusions` };
  }
});

AgentTools.register({
  name: "draft_proposed_findings",
  description: "Create the draft document: Proposed Findings of Fact and Conclusions of Law, from the proof chart, with the court caption and signature block.",
  parameters: { type: "object", properties: {} },
  edits: true,
  guide: "draft_proposed_findings: create the proposed findings of fact and conclusions of law as a draft",
  run: async (args, ctx) => {
    { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
    if (Findings.build(ctx.caseData).empty) return ctx.fail("No claims with elements on the case board yet; add elements and connect the evidence first.");
    const out = draftFindings();
    return { result: { draft: out.draft.title, findings: out.findings, conclusions: out.conclusions, notProved: out.gaps.map(g => g.element) }, step: `Drafted ${out.draft.title}` };
  }
});
