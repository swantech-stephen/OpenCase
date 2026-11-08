// Function Module: confirmRemoveCount
window.confirmRemoveCount = async function confirmRemoveCount(index) {
  const count = caseData.counts?.[index];
  if (!count) return;
  if (count.filed) {
    notify("This count is marked as Filed and locked. Unlock it first before deleting.", "error");
    return;
  }
  const confirmed = await confirmDialog({
    title: `Delete Count ${getRoman(index + 1)}?`,
    message: count.title || count.description,
    confirmLabel: "Delete count",
    danger: true
  });
  if (!confirmed) return;
  caseData.counts.splice(index, 1);
  if (editingState?.category === "counts") editingState = null;
  refreshCounts();
}
