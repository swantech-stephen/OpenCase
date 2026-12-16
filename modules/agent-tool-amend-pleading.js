// Agent tool: amend_pleading reads the amended-complaint draft (what moved, what filing would change, what to
// review) and can start one from the filed complaint. Editing and filing stay with the person in the panel.
AgentTools.register({
  name: "amend_pleading",
  description: "Amend the complaint: start an amended complaint from the filed one, see the redline summary, which facts and counts move, and which references to old paragraph numbers need review.",
  parameters: { type: "object", properties: {
    start: { type: "boolean", description: "Start a draft from the filed complaint when there isn't one." },
    redline: { type: "boolean", description: "Include the redline as text." }
  } },
  edits: true,
  subagents: true,
  guide: "amend_pleading: the amended-complaint draft, its redline and what filing it would change; start: true begins one from the filed complaint.",
  run: async (args, ctx) => {
    if (args.start && !caseData.amendmentDraft) {
      const doc = CaseDocs.complaint(caseData);
      if (!doc) return ctx.fail("There's no complaint in the case to start from.");
      const paras = AmendPleading.fromDocument(doc);
      if (!paras) return ctx.fail("The complaint's paragraphs aren't numbered in its text.");
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      caseData.amendmentDraft = AmendPleading.start(paras, { docId: doc.id || "", label: "Complaint", today: new Date().toISOString().slice(0, 10) });
      saveCaseState();
    }
    const d = caseData.amendmentDraft;
    const filed = (caseData.amendments || []).map(a => ({ label: a.label, by: a.by, filed_on: a.filedOn, served_on: a.servedOn, summary: a.summary,
      to_review: (a.flags || []).filter(f => !f.reviewed).map(f => `${f.label}: ${f.why}`) }));
    if (!d) return { result: { draft: null, amendments: filed, note: "No amended draft. Open Amend a pleading, or call with start: true." }, step: "Amend: no draft" };
    const im = AmendPleading.impact(caseData, d);
    const result = {
      summary: im.summary, paragraphs: d.paragraphs.length,
      changes: im.changes, facts: im.facts, counts: im.counts.map(c => ({ title: c.title, action: c.action, range: c.range })),
      to_review: im.flags.map(f => `${f.label}: ${f.why}`), amendments: filed
    };
    if (args.redline) result.redline = AmendPleading.redlineHtml(d).replace(/<del>(.*?)<\/del>/g, "[-$1-]").replace(/<ins>(.*?)<\/ins>/g, "{+$1+}").replace(/<[^>]+>/g, "");
    return { result, step: `Amend: ${im.summary}` };
  }
});
