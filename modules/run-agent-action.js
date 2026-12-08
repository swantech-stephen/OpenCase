// Function Module: runAgentAction
// Carries out one action tool call from the chat's Agent mode (issue #80) and returns { result, step }: result goes
// back to the model, step is the line shown in the chat thread (null when nothing was done).
window.runAgentAction = async function runAgentAction(name, rawArgs, run) {
  const args = ChatAgent.parseArgs(rawArgs);

  if (name !== "reanalyze_exhibit") return { result: { error: `Unknown action: ${name}` }, step: null };

  const exhibits = CaseDocs.exhibits(caseData);
  if (!exhibits.length) return { result: { error: "No exhibits uploaded yet." }, step: null };

  const index = ChatAgent.findExhibitIndex(exhibits, args.exhibitId);
  if (index === -1) return { result: { error: `Exhibit "${args.exhibitId}" not found.` }, step: null };

  const ex = exhibits[index];
  const blocked = ChatAgent.claimAction(run, ex.id);
  if (blocked) return { result: { error: blocked }, step: null };

  const pageCount = Array.isArray(ex.pages) && ex.pages.length ? ex.pages.length : 1;
  const pages = ChatAgent.pickPages(args.pages, pageCount);
  const question = typeof args.question === "string" ? args.question.trim() : "";

  const ok = await reimportExhibit(index, question || null, pages);
  // Read back from the same object: the exhibit may have been renumbered while the AI was working
  const label = ex.id;
  if (!ok) {
    return {
      result: { error: `Re-analysis of ${label} failed. See the Activity panel for the reason.` },
      step: { text: ChatAgent.stepText(label, pages, question, "failed"), ref: label, failed: true }
    };
  }
  return {
    result: {
      exhibit: label,
      pages,
      description: String(ex.description || "").slice(0, 4000),
      relevance: String(ex.relevance || "").slice(0, 2000)
    },
    step: { text: ChatAgent.stepText(label, pages, question), ref: label }
  };
};
