// Function Module: editItem
window.editItem = function editItem(category, index) {
  editingState = { category, index };
  refreshView(category);
}
