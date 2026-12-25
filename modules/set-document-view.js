// Function Module: setDocumentFilter / setDocumentSort / setAllDocumentsCollapsed
// Toolbar actions for the combined document list (see render-document-list.js).
const DOCUMENT_LAYOUT_KEY = "supersuit.documentLayout";

/** The layout, tile size and wide panel last chosen on this computer */
window.restoreDocumentLayout = function restoreDocumentLayout() {
  if (window.documentLayoutRestored) return;
  window.documentLayoutRestored = true;
  try {
    const kept = JSON.parse(localStorage.getItem(DOCUMENT_LAYOUT_KEY) || "null");
    if (kept) documentView = DocumentList.normalizeView({ ...documentView, layout: kept.layout, size: kept.size, wide: kept.wide });
  } catch {}
};

function keepDocumentLayout() {
  try { localStorage.setItem(DOCUMENT_LAYOUT_KEY, JSON.stringify({ layout: documentView.layout, size: documentView.size, wide: documentView.wide })); } catch {}
}

/** Cards, List, Grid or Pages */
window.setDocumentLayout = function setDocumentLayout(layout) {
  documentView = DocumentList.normalizeView({ ...documentView, layout, open: "" });
  keepDocumentLayout();
  renderDocumentList();
};

/** Tile size for Grid and Pages */
window.setDocumentTileSize = function setDocumentTileSize(size) {
  documentView = DocumentList.normalizeView({ ...documentView, size });
  keepDocumentLayout();
  renderDocumentList();
};

/** A wider documents panel, for more tiles across */
window.toggleDocumentWide = function toggleDocumentWide() {
  documentView = DocumentList.normalizeView({ ...documentView, wide: !documentView.wide });
  keepDocumentLayout();
  renderDocumentList();
};

/** In List, Grid and Pages: opens one document's full card in place (or closes it) */
window.toggleDocumentOpen = function toggleDocumentOpen(key) {
  documentView = DocumentList.normalizeView({ ...documentView, open: documentView.open === key ? "" : key });
  renderDocumentList();
  if (documentView.open) document.querySelector("#documentList .doc-open-card")?.scrollIntoView({ block: "nearest" });
};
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
  if (!item) return false;
  const hidden = !DocumentList.matches(item, documentView.filter);
  // In List, Grid and Pages a document's card is drawn only when it is open, and a jump to it needs the card
  const key = DocumentList.keyOf(item);
  const closed = documentView.layout !== "cards" && documentView.open !== key;
  if (!hidden && !closed) return false;
  documentView = DocumentList.normalizeView({ ...documentView, ...(hidden ? { filter: "all" } : {}), ...(documentView.layout !== "cards" ? { open: key } : {}) });
  renderDocumentList();
  return hidden;
}
