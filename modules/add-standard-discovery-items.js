// Function Module: addStandardDiscoveryItems
window.addStandardDiscoveryItems = function addStandardDiscoveryItems(kind) {
  const set = DISCOVERY_SETS[kind];
  const added = set.defaults(getDocumentContext()).map(text => ({ id: newDiscoveryId(), text, response: "", servedBy: PartySide.ourSide(caseData.partyRole), status: "Pending" }));
  caseData[kind].push(...added);
  refreshDiscoverySet(kind);
  logAI("Discovery Updated", `Added ${added.length} standard ${set.plural}.`);
}
