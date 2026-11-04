// Function Module: cancelInlineEdit
window.cancelInlineEdit = function cancelInlineEdit() {
  const previousCategory = editingState?.category;
  editingState = null;
  if (previousCategory) refreshView(previousCategory);
}
