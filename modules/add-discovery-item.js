// Function Module: addDiscoveryItem
window.addDiscoveryItem = function addDiscoveryItem(kind) {
  const input = document.getElementById(`new-dsc-${kind}`);
  const text = input?.value.trim();
  if (!text) {
    notify(`Write the ${DISCOVERY_SETS[kind].noun} before adding it.`, "error");
    revealInWorkspace(input)?.focus();
    return;
  }
  const servedBy = PartySide.normalizeSide(document.getElementById(`new-dsc-side-${kind}`)?.value, PartySide.defaultSide(kind, caseData.partyRole, "manual"));
  const servedOn = DiscoveryResponse.parseDate(document.getElementById(`new-dsc-served-${kind}`)?.value);
  // Our interrogatories: warn before the set goes over the limit, counting discrete subparts (#648)
  const over = kind === "interrogatories" && servedBy === PartySide.ourSide(caseData.partyRole) ? InterrogatoryCount.preview(caseData, text, { law: docLawId() }) : null;
  caseData[kind].push({ id: newDiscoveryId(), text, response: "", servedBy, status: "Pending", servedOn });
  if (over && over.over) notify(`That makes about ${over.after} interrogatories counting subparts, over the limit of ${over.limit} (${over.rule}). Open Count to see which to merge or cut.`, "error");
  refreshDiscoverySet(kind);
  revealInWorkspace(document.getElementById(`new-dsc-${kind}`))?.focus();
}
