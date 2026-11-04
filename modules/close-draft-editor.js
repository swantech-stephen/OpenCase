// Function Module: closeDraftEditor
window.closeDraftEditor = function closeDraftEditor() {
  flushActiveDraft();
  activeDraftId = null;
  const dialog = document.getElementById("pleadingModal");
  if (dialog?.open) dialog.close();
  renderDrafts();
}
