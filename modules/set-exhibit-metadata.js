// Function Module: setExhibitMetadata
window.setExhibitMetadata = function setExhibitMetadata(exhibit, record) {
  (caseData.exhibits || []).forEach(ex => {
    if (record.originalId && Array.isArray(ex.metadata)) ex.metadata = ex.metadata.filter(m => m?.originalId !== record.originalId);
  });
  exhibit.metadata = [...metadataList(exhibit), record];
}
