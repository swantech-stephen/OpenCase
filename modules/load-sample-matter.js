// Function Module: loadSampleMatter, freshDemoCase

/**
 * A copy of a sample case with its dates moved up to now (DemoCases.fresh), so it doesn't open on a screen of
 * overdue deadlines. window.DEMO_FIXED_DATES keeps the dates as written, for tests that check them.
 */
window.freshDemoCase = function freshDemoCase(data) {
  return window.DEMO_FIXED_DATES ? structuredClone(data) : DemoCases.fresh(data);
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
  notify(`Loaded the sample matter. Every name and detail in it is fictional.`, "success");
}
