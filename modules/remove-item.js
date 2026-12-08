// Function Module: removeItem
window.removeItem = function removeItem(category, index) {
  // Exhibits, the answer and discovery files are tagged documents (case-documents.js); removing one renumbers
  // the exhibits after it
  const docKind = CaseDocs.CATEGORY_KIND[category];
  if (docKind) {
    const doc = CaseDocs.ofKind(caseData, docKind)[index];
    if (doc) checkpointCase(`deleting ${doc.id || "a document"}`);
    if (doc) CaseDocs.remove(caseData, doc);
    refreshView(category);
    return;
  }

  if (Array.isArray(caseData[category])) {
    checkpointCase(category === "timeline" ? `deleting chronology event ${index + 1}` : "deleting an item");
    caseData[category].splice(index, 1);
    refreshView(category);
  }
}
