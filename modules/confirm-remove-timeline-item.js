// Function Module: confirmRemoveTimelineItem
window.confirmRemoveTimelineItem = async function confirmRemoveTimelineItem(index) {
  const item = caseData.timeline[index];
  if (!item) return;
  if (item.filed) {
    notify("This event is marked as Filed and locked. Unlock it first before deleting.", "error");
    return;
  }
  const confirmed = await confirmDialog({
    title: "Delete this event?",
    message: `${item.date ? `${item.date}: ` : ""}${item.event || ""}`,
    confirmLabel: "Delete event",
    danger: true
  });
  if (confirmed) removeItem('timeline', index);
}
