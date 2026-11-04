// Function Module: exhibitMetadataRecords
window.exhibitMetadataRecords = function exhibitMetadataRecords(exhibit) {
  const records = [];
  originalsOf(exhibit).forEach(orig => {
    const record = findMetadataRecord(orig.id);
    if (record) records.push(record);
  });
  metadataList(exhibit).filter(m => !m.originalId).forEach(m => records.push(m));
  return records;
}
