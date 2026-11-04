// Function Module: startEmptyCase
window.startEmptyCase = function startEmptyCase() {
  closeDraftEditor();
  caseData = createEmptyCase();
  editingState = null;
  renderAll();
}
