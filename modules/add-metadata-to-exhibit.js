// Function Module: addMetadataToExhibit
window.addMetadataToExhibit = function addMetadataToExhibit(exhibit, file) {
  const record = metadataRefs.get(file);
  if (!record) return;
  const known = metadataList(exhibit).some(m => record.originalId
    ? m.originalId === record.originalId
    : !m.originalId && m.file?.name === record.file.name && m.file?.size === record.file.size);
  if (!known) exhibit.metadata = [...metadataList(exhibit), record];
}
