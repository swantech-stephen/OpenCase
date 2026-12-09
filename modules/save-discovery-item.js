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
  const typed = parseInt(document.getElementById("edit-dsc-number")?.value, 10);
  if (typed > 0) item.number = typed;
  else delete item.number;
  item.response = document.getElementById("edit-dsc-response")?.value.trim() || "";
  const served = document.getElementById("edit-dsc-served");
  if (served) item.servedOn = DiscoveryResponse.parseDate(served.value);
  const extended = document.getElementById("edit-dsc-served-extended");
  if (extended) {
    const day = DiscoveryResponse.parseDate(extended.value);
    if (day) item.extendedTo = day; else delete item.extendedTo;
  }
  item.servedBy = PartySide.normalizeSide(document.getElementById("edit-dsc-side")?.value, item.servedBy);
  const filedEl = document.getElementById("edit-dsc-filed");
  if (filedEl) item.filed = filedEl.checked;
  item.status = PartySide.normalizeDiscoveryStatus(kind, document.getElementById("edit-dsc-status")?.value, item.response);
  // A response with the status left on "not yet" counts as given
  if (item.status === "Pending" && item.response) item.status = PartySide.respondedStatus(kind);
  editingState = null;
  refreshDiscoverySet(kind);
}
