// Function Module: setDocumentFilter / setDocumentSort / setAllDocumentsCollapsed
// Toolbar actions for the combined document list (see render-document-list.js).
window.setDocumentFilter = function setDocumentFilter(filter) {
  documentView = DocumentList.normalizeView({ ...documentView, filter });
  renderDocumentList();
}

window.setDocumentSort = function setDocumentSort(sort) {
  documentView = DocumentList.normalizeView({ ...documentView, sort });
  renderDocumentList();
}

/** Opens or closes every document card on screen (only the ones the filter shows). */
window.setAllDocumentsCollapsed = function setAllDocumentsCollapsed(collapsed) {
  document.querySelectorAll("#documentList .exhibit-card > .exhibit-card-head > .collapse-toggle").forEach(btn => {
    setCollapseOpen(btn.dataset.collapseId, !collapsed);
  });
}

/** Shows every category again if the filter hides documents of this kind. True when the filter changed. */
window.showDocumentKind = function showDocumentKind(kind) {
  if (documentView.filter === "all" || documentView.filter === kind) return false;
  documentView = DocumentList.normalizeView({ ...documentView, filter: "all" });
  renderDocumentList();
  return true;
}
