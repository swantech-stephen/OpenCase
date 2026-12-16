// Agent tool: trial_notebook (issue #490). The same notebook the Trial notebook button builds.
AgentTools.register({
  name: "trial_notebook",
  description: "Trial notebook / trial binder: what still needs work before trial (elements with no proof, witnesses with no outline, exhibits missing foundation), and optionally save the whole printable binder as a draft.",
  parameters: {
    type: "object",
    properties: {
      save: { type: "boolean", description: "Save the notebook as a draft (default false: just report the gaps)" },
      sections: { type: "array", items: { type: "string", enum: TrialNotebook.SECTIONS.map(s => s.id) }, description: "Tabs to include (default all)" }
    }
  },
  edits: true,
  subagents: true,
  guide: "trial_notebook lists what still needs work before trial and can save the printable trial binder as a draft (save: true).",
  run: async (args = {}, ctx) => {
    const only = Array.isArray(args.sections) && args.sections.length ? args.sections : null;
    const gaps = TrialNotebook.gaps(caseData);
    if (args.save) {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const nb = saveTrialNotebookDraft(only);
      return { result: { saved: nb.title, tabs: nb.sections.map(s => s.title), gaps: gaps.map(g => g.text) }, step: `Saved the trial notebook (${nb.sections.length} tabs, ${gaps.length} gaps)` };
    }
    return { result: { tabs: TrialNotebook.SECTIONS.map(s => s.title), gaps: gaps.map(g => g.text) }, step: `Trial notebook: ${gaps.length} gap${gaps.length === 1 ? "" : "s"} before trial` };
  }
});
