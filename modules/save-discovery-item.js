// Function Module: saveDiscoveryItem
window.saveDiscoveryItem = function saveDiscoveryItem(kind, index) {
  const item = caseData[kind]?.[index];
  if (!item) return;
  const text = document.getElementById("edit-dsc-text")?.value.trim();
  if (!text) {
    notify(`The ${DISCOVERY_SETS[kind].noun} can't be empty. Delete it instead if it's no longer needed.`, "error");
    return;
  }
  item.text = text;
  item.response = document.getElementById("edit-dsc-response")?.value.trim() || "";
  editingState = null;
  refreshDiscoverySet(kind);
}
