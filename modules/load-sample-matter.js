// Function Module: loadSampleMatter
window.loadSampleMatter = async function loadSampleMatter(key) {
  const sample = SAMPLE_MATTERS[key] || DEMO_CASES[key];
  if (!sample) return;

  if (caseHasContent()) {
    const confirmed = await confirmDialog({
      title: "Replace the current case?",
      message: `Loading the sample "${sample.label}" replaces the case in this browser. Save it to the cloud first if you want to keep it.`,
      confirmLabel: "Load sample",
      danger: true
    });
    if (!confirmed) return;
  }

  closeDraftEditor();
  caseData = structuredClone(sample.data);
  editingState = null;
  normalizeCaseData();
  renderAll();
  notify(`Loaded the sample matter. Every name and detail in it is fictional.`, "success");
}
