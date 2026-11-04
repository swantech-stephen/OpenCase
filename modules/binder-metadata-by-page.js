// Function Module: binderMetadataByPage
window.binderMetadataByPage = function binderMetadataByPage(exhibit) {
  const byPage = new Map();
  const add = (pageIdx, record) => byPage.set(pageIdx, [...(byPage.get(pageIdx) || []), record]);
  const placed = new Set();
  (exhibit.pages || []).forEach((page, pageIdx) => {
    const id = page?.original?.id;
    if (!id || placed.has(id)) return;
    placed.add(id);
    const record = findMetadataRecord(id);
    if (record) add(pageIdx, record);
  });
  metadataList(exhibit).filter(m => !m.originalId).forEach(m => add(0, m));
  return byPage;
}
