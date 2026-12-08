// Function Module: reindexExhibits
// Names every document from its place in the list ("Exhibit 1", "Answer", "Discovery 2") and relabels its pages.
// See CaseDocs.reindex in case-documents.js.
window.reindexExhibits = function reindexExhibits() {
  CaseDocs.reindex(caseData);
}
