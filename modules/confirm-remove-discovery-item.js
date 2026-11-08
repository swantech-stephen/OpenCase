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
    title: `Delete ${set.itemLabel} No. ${index + 1}?`,
    message: item.text,
    confirmLabel: `Delete ${set.noun}`,
    danger: true
  });
  if (!confirmed) return;
  caseData[kind].splice(index, 1);
  if (editingState?.category === kind) editingState = null;
  refreshDiscoverySet(kind);
}
