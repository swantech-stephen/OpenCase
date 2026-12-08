// Function Module: findMetadataRecord
window.findMetadataRecord = function findMetadataRecord(originalId) {
  for (const ex of CaseDocs.exhibits(caseData) || []) {
    const found = metadataList(ex).find(m => m.originalId === originalId);
    if (found) return found;
  }
  return null;
}
