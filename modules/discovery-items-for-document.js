// Function Module: discoveryItemsForDocument
window.discoveryItemsForDocument = function discoveryItemsForDocument(kind, ctx) {
  const ours = PartySide.ourSide(caseData.partyRole);
  if (PartySide.filterBySide(caseData[kind], "ours", caseData.partyRole).length === 0) {
    caseData[kind].push(...DISCOVERY_SETS[kind].defaults(ctx).map(text => ({ id: newDiscoveryId(), text, response: "", servedBy: ours, status: "Pending" })));
    refreshDiscoverySet(kind);
    notify(`Added the standard ${DISCOVERY_SETS[kind].plural} to the case. Edit them there and create the document again to update it.`, "info");
  }
  // Our documents hold only what our side serves, never the other side's items
  return PartySide.filterBySide(caseData[kind], "ours", caseData.partyRole);
}
