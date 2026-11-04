// Function Module: refreshDiscoverySet
window.refreshDiscoverySet = function refreshDiscoverySet(kind) {
  renderDiscoverySet(kind);
  renderMatterHeader();
  saveCaseState();
}
