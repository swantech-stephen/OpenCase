// Function Module: confirmRemoveDiscoveryItem
window.confirmRemoveDiscoveryItem = async function confirmRemoveDiscoveryItem(kind, index) {
  const set = DISCOVERY_SETS[kind];
  const item = caseData[kind]?.[index];
  if (!item) return;
  if (item.filed) {
    notify(`This ${set?.noun || "item"} is marked as Filed and locked. Unlock it first before deleting.`, "error");
    return;
  }
  const confirmed = await confirmDialog({
    // The number and side shown on the item itself (each side numbers its own, served number first)
    title: `Delete ${PartySide.isOurs(item, caseData.partyRole) ? "our" : "their"} ${set.itemLabel} No. ${DiscoveryResponse.servedNumbers(caseData[kind], caseData.partyRole)[index]}?`,
    message: item.text,
    confirmLabel: `Delete ${set.noun}`,
    danger: true
  });
  if (!confirmed) return;
  caseData[kind].splice(index, 1);
  if (editingState?.category === kind) editingState = null;
  refreshDiscoverySet(kind);
}
