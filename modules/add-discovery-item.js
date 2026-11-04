// Function Module: addDiscoveryItem
window.addDiscoveryItem = function addDiscoveryItem(kind) {
  const input = document.getElementById(`new-dsc-${kind}`);
  const text = input?.value.trim();
  if (!text) {
    notify(`Write the ${DISCOVERY_SETS[kind].noun} before adding it.`, "error");
    input?.focus();
    return;
  }
  caseData[kind].push({ id: newDiscoveryId(), text, response: "" });
  refreshDiscoverySet(kind);
  document.getElementById(`new-dsc-${kind}`)?.focus();
}
