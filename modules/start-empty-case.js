// Function Module: startEmptyCase
window.startEmptyCase = function startEmptyCase() {
  closeDraftEditor();
  checkpointCase("starting an empty case");
  caseData = createEmptyCase();
  editingState = null;
  renderAll();
}
