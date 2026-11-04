// Function Module: metadataList
window.metadataList = function metadataList(exhibit) {
  return Array.isArray(exhibit?.metadata) ? exhibit.metadata.filter(m => m && typeof m === "object") : [];
}
