// Function Module: toggleFiledItem
/**
 * Toggles the "Filed" state of an item (timeline admission, discovery request, count).
 * Unlocking requires confirmation to prevent accidental modification of filed court records.
 */
window.toggleFiledItem = async function toggleFiledItem(category, index) {
  const list = caseData && caseData[category];
  if (!list || !list[index]) return;
  const item = list[index];

  if (item.filed) {
    const ok = await confirmDialog({
      title: "Unlock Filed Item?",
      message: "This item is marked as filed with the court or received from the clerk. Modifying it may cause it to diverge from official records. Do you want to unlock it to allow editing?",
      confirmLabel: "Unlock",
      danger: true
    });
    if (!ok) return;
    item.filed = false;
    notify("Item unlocked.");
  } else {
    item.filed = true;
    notify("Item marked as Filed and locked against accidental edits.");
  }

  saveCaseState();
  refreshView(category);
};
