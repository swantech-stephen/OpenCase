// Function Module: editItem
window.editItem = async function editItem(category, index) {
  const list = caseData && caseData[category];
  const item = Array.isArray(list) ? list[index] : null;

  if (item && item.filed) {
    const ok = await confirmDialog({
      title: "Unlock Filed Item?",
      message: "This item is marked as filed with the court or received from the clerk. Modifying it may cause it to diverge from official records. Do you want to unlock it to edit?",
      confirmLabel: "Unlock and Edit",
      danger: true
    });
    if (!ok) return;
    item.filed = false;
    saveCaseState();
  }

  editingState = { category, index };
  refreshView(category);
};
