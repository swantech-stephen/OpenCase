// Function Module: discoveryItemsForDocument
window.discoveryItemsForDocument = function discoveryItemsForDocument(kind, ctx) {
  if (caseData[kind].length === 0) {
    caseData[kind] = DISCOVERY_SETS[kind].defaults(ctx).map(text => ({ id: newDiscoveryId(), text, response: "" }));
    refreshDiscoverySet(kind);
    notify(`Added the standard ${DISCOVERY_SETS[kind].plural} to the case. Edit them there and create the document again to update it.`, "info");
  }
  return caseData[kind];
}
