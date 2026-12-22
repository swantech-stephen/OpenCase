// Agent tool: trial_notebook (issue #490). The same notebook the Trial notebook button builds.
AgentTools.register({
  name: "trial_notebook",
  description: "Trial notebook / trial binder: what still needs work before trial (elements with no proof, witnesses with no outline, exhibits missing foundation), and optionally save the whole printable binder as a draft.",
  parameters: {
    type: "object",
    properties: {
      save: { type: "boolean", description: "Save the notebook as a draft (default false: just report the gaps)" },
      sections: { type: "array", items: { type: "string", enum: TrialNotebook.SECTIONS.map(s => s.id) }, description: "Tabs to include (default all)" },
      ...ToolRouter.PAGE_ARGS
    }
  },
  edits: true,
  subagents: true,
  guide: "trial_notebook lists what still needs work before trial and can save the printable trial binder as a draft (save: true).",
  run: async (args = {}, ctx) => {
    const only = Array.isArray(args.sections) && args.sections.length ? args.sections : null;
    const gaps = TrialNotebook.gaps(caseData);
    // The gaps a page at a time, with how many each tab has, so a long list still says where the work is
    const byTab = {};
    gaps.forEach(g => { const t = (TrialNotebook.SECTIONS.find(s => s.id === g.section) || {}).title || g.section; byTab[t] = (byTab[t] || 0) + 1; });
    const p = ToolRouter.page(gaps.filter(g => !only || only.includes(g.section)), args, { limit: 40, tool: "trial_notebook", noun: "gaps", text: g => g.text });
    const listed = { gapCount: gaps.length, gapsByTab: byTab, gaps: p.rows.map(g => g.text), ...(p.info.more || p.info.matched != null ? { gapsPage: p.info } : {}) };
    if (args.save) {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const nb = saveTrialNotebookDraft(only);
      return { result: { saved: nb.title, tabs: nb.sections.map(s => s.title), ...listed }, step: `Saved the trial notebook (${nb.sections.length} tabs, ${gaps.length} gaps)` };
    }
    return { result: { tabs: TrialNotebook.SECTIONS.map(s => s.title), ...listed }, step: `Trial notebook: ${gaps.length} gap${gaps.length === 1 ? "" : "s"} before trial` };
  }
});
