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

/** Shows every document again if the current filter (a category or a tag) hides this one, the index-th document
 *  of its kind. True when the filter changed. */
window.showDocumentKind = function showDocumentKind(kind, index = 0) {
  const item = DocumentList.items(caseData).find(i => i.kind === kind && i.index === index);
  if (!item || DocumentList.matches(item, documentView.filter)) return false;
  documentView = DocumentList.normalizeView({ ...documentView, filter: "all" });
  renderDocumentList();
  return true;
}
