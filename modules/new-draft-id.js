// Function Module: newDraftId
window.newDraftId = function newDraftId() {
  return `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
