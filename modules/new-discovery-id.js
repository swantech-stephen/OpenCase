// Function Module: newDiscoveryId
window.newDiscoveryId = function newDiscoveryId() {
  return `dsc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
