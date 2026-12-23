// Function Module: loadSampleMatter, freshDemoCase

/**
 * A copy of a sample case with its dates moved up to now (DemoCases.fresh), so it doesn't open on a screen of
 * overdue deadlines. window.DEMO_FIXED_DATES keeps the dates as written, for tests that check them.
 */
window.freshDemoCase = function freshDemoCase(data) {
  const copy = window.DEMO_FIXED_DATES ? structuredClone(data) : DemoCases.fresh(data);
  // The lived-in demo's everyday records (people, notes, payments, letters), each added by its own feature
  DemoLivedIn.furnish(copy);
  return copy;
};

window.loadSampleMatter = async function loadSampleMatter(key) {
  const sample = SAMPLE_MATTERS[key] || DEMO_CASES[key];
  if (!sample) return;

  // In the demo every case is a sample, so switching between them doesn't need a warning
  if (!IS_DEMO && caseHasContent()) {
    const confirmed = await confirmDialog({
      title: "Replace the current case?",
      message: `Loading the sample "${sample.label}" replaces the case in this browser. Save it to the cloud first if you want to keep it.`,
      confirmLabel: "Load sample",
      danger: true
    });
    if (!confirmed) return;
  }

  closeDraftEditor();
  checkpointCase(`loading the sample "${sample.label}"`);
  caseData = freshDemoCase(sample.data);
  editingState = null;
  normalizeCaseData();
  renderAll();
  // The demo's banner names the case that is open, however it was opened (its own list, or the Demos menu)
  const pick = document.getElementById("demoCasePick");
  if (pick && DEMO_CASES[key]) pick.value = key;
  // A recorded agent run (demo-agent-run.js) belongs to the case it played on; its button shows for cases with one
  if (demoReplay) { demoReplay = null; updateChatWidgetVisibility(); }
  const watch = document.getElementById("demoAgentRunBtn");
  if (watch) watch.hidden = !demoAgentRunFor(key);
  notify(`Loaded the sample matter. Every name and detail in it is fictional.`, "success");
}
